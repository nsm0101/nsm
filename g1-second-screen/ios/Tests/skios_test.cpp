// Host test of the iOS bridge (Linux or macOS): builds skios.cpp against the
// ScouterKit core with -DSCOUTER_G1_NO_BLUEZ, as the iOS app does.
//   Tests/run.sh
#include <cassert>
#include <cstdio>
#include <cstring>

#include "skios.h"
#include "c/scouter_kit_c.h"

static int connects[2], stops;

int main() {
  // Manufacturer data as iOS reports it: company 0xFFFF, version 1, flags, pair ID.
  const uint8_t left[] = {0xFF, 0xFF, 1, 0x01, 'P', '4', '2'};
  const uint8_t right[] = {0xFF, 0xFF, 1, 0x00, 'P', '4', '2'};
  const uint8_t bench[] = {0xFF, 0xFF, 1, 0x03, 'X'};
  const uint8_t other[] = {0x4C, 0x00, 1, 0x01, 'X'};
  int no_panel = -1;
  char id[8];
  assert(skios_arm_from_manufacturer_data(left, sizeof left, &no_panel, id, sizeof id) == 0);
  assert(no_panel == 0 && std::strcmp(id, "P42") == 0);
  assert(skios_arm_from_manufacturer_data(right, sizeof right, &no_panel, nullptr, 0) == 1);
  assert(skios_arm_from_manufacturer_data(bench, sizeof bench, &no_panel, nullptr, 0) == 0 && no_panel == 1);
  assert(skios_arm_from_manufacturer_data(other, sizeof other, nullptr, nullptr, 0) == -1);

  // No arm ever answers: init must call connect for both arms, time out with
  // an error, stop the link and leave the library ready for another init.
  skios_link link{};
  link.connect = [](void *, int arm) { connects[arm]++; };
  link.write = [](void *, int, int, const uint8_t *, size_t) { return 1; };
  link.stop = [](void *) { stops++; };
  char error[256];
  for (int round = 1; round <= 2; round++) {
    int e = skios_init(&link, 100, 9, 1500, 0, 0, error, sizeof error);
    std::printf("round %d: init -> %d (%s); connects L%d R%d, stops %d\n", round, e, error, connects[0], connects[1],
                stops);
    assert(e != 0 && connects[0] == round && connects[1] == round);
  }
  skios_link_up(0, 247); // events after deinit are dropped, not crashes
  std::puts("skios_test: pass");
  return 0;
}
