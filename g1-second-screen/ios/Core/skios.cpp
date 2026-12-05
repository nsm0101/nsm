// skios: the ScouterKit Transport over a link written in Swift (CoreBluetooth).
// Link events are queued here and handed to the library on its Bluetooth
// thread in Poll(); actions go out through skios_link's callbacks.
#include "skios.h"

#include <algorithm>
#include <chrono>
#include <cstdio>
#include <condition_variable>
#include <cstring>
#include <deque>
#include <mutex>
#include <string>
#include <vector>

#include "g1/scouter_kit_g1.hpp"

namespace {

namespace g1 = scouter_kit::g1;

class SwiftTransport final : public g1::Transport {
public:
  explicit SwiftTransport(const skios_link &link) : link_(link) {}

  bool Start(Events *events, const bool present[2]) override {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      events_ = events;
    }
    for (int arm = 0; arm < 2; arm++)
      if (present[arm] && link_.connect) link_.connect(link_.context, arm);
    return true;
  }

  bool Write(int arm, int channel, const uint8_t *data, size_t n) override {
    return link_.write && link_.write(link_.context, arm, channel, data, n) != 0;
  }

  void Poll(int timeout_ms) override {
    std::deque<Item> items;
    {
      std::unique_lock<std::mutex> lock(mutex_);
      cv_.wait_for(lock, std::chrono::milliseconds(timeout_ms), [&] { return woken_ || !items_.empty(); });
      woken_ = false;
      items.swap(items_);
    }
    for (Item &i : items) {
      switch (i.kind) {
      case Item::UP: events_->LinkUp(i.arm, i.value); break;
      case Item::DOWN: events_->LinkDown(i.arm); break;
      case Item::DATA: events_->Data(i.arm, i.bytes.data(), i.bytes.size()); break;
      case Item::FOUND: events_->Found(i.arm, i.text); break;
      case Item::PROBLEM: events_->Problem(g1::InitError(i.value), i.text); break;
      }
    }
  }

  void Wake() override {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      woken_ = true;
    }
    cv_.notify_all();
  }

  void Disconnect(int arm) override {
    if (link_.disconnect) link_.disconnect(link_.context, arm);
  }
  void Hold(int arm, int ms) override {
    if (link_.hold) link_.hold(link_.context, arm, ms);
  }
  void Stop() override {
    if (link_.stop) link_.stop(link_.context);
  }

  struct Item {
    enum Kind { UP, DOWN, DATA, FOUND, PROBLEM } kind;
    int arm = 0;
    int value = 0; // UP: mtu; PROBLEM: error
    std::vector<uint8_t> bytes;
    std::string text;
  };
  void Push(Item item) {
    {
      std::lock_guard<std::mutex> lock(mutex_);
      if (!events_) return; // not started (or stopped): nothing listens
      items_.push_back(std::move(item));
    }
    cv_.notify_all();
  }
  void Detach() {
    std::lock_guard<std::mutex> lock(mutex_);
    events_ = nullptr;
    items_.clear();
  }

private:
  skios_link link_;
  Events *events_ = nullptr;
  std::mutex mutex_;
  std::condition_variable cv_;
  std::deque<Item> items_;
  bool woken_ = false;
};

std::mutex g_mutex; // guards g_transport's lifetime against link events
SwiftTransport *g_transport = nullptr;

void Push(SwiftTransport::Item item) {
  std::lock_guard<std::mutex> lock(g_mutex);
  if (g_transport) g_transport->Push(std::move(item));
}

} // namespace

extern "C" {

int skios_init(const skios_link *link, int dx, int dy, int timeout_ms, int keep_sessions, int log, char *error,
               size_t error_size) {
  if (error && error_size) error[0] = 0;
  if (!link) return g1::ERROR_BLUETOOTH_ERROR;
  {
    std::lock_guard<std::mutex> lock(g_mutex);
    if (g_transport) {
      if (error && error_size) std::snprintf(error, error_size, "already initialised");
      return g1::ERROR_BLUETOOTH_ERROR;
    }
    g_transport = new SwiftTransport(*link);
  }
  g1::GrayConfig gc;
  gc.dx = dx;
  gc.dy = dy;
  g1::Connection conn;
  conn.timeout_ms = timeout_ms;
  conn.keep_sessions = keep_sessions != 0;
  conn.log = log != 0;
  conn.transport = g_transport;
  std::string message;
  g1::InitError e = g1::Init(&gc, &message, &conn);
  if (e != g1::ERROR_NONE) {
    if (error && error_size) std::snprintf(error, error_size, "%s", message.c_str());
    skios_deinit();
  }
  return int(e);
}

void skios_deinit(void) {
  g1::Deinit();
  std::lock_guard<std::mutex> lock(g_mutex);
  if (g_transport) g_transport->Detach();
  delete g_transport;
  g_transport = nullptr;
}

void skios_link_up(int arm, int mtu) { Push({SwiftTransport::Item::UP, arm, mtu, {}, {}}); }
void skios_link_down(int arm) { Push({SwiftTransport::Item::DOWN, arm, 0, {}, {}}); }
void skios_link_data(int arm, const uint8_t *data, size_t n) {
  Push({SwiftTransport::Item::DATA, arm, 0, std::vector<uint8_t>(data, data + n), {}});
}
void skios_link_found(int arm, const char *identifier) {
  Push({SwiftTransport::Item::FOUND, arm, 0, {}, identifier ? identifier : ""});
}
void skios_link_problem(int error, const char *message) {
  Push({SwiftTransport::Item::PROBLEM, 0, error, {}, message ? message : ""});
}

int skios_arm_from_manufacturer_data(const uint8_t *data, size_t n, int *no_panel, char *pair_id,
                                     size_t pair_id_size) {
  // iOS: [0xFF 0xFF company][1 version][flags: bit 0 left, bit 1 no panel][pair ID...]
  if (!data || n < 5 || data[0] != 0xFF || data[1] != 0xFF || data[2] != 1) return -1;
  int flags = data[3];
  if (no_panel) *no_panel = (flags & 2) ? 1 : 0;
  if (pair_id && pair_id_size) {
    size_t len = std::min(n - 4, pair_id_size - 1);
    std::memcpy(pair_id, data + 4, len);
    pair_id[len] = 0;
  }
  return (flags & 1) ? 0 : 1;
}

} // extern "C"
