/* skios: ScouterKit on iOS. Plugs a CoreBluetooth link (written in Swift) into
   the ScouterKit core (vendor/scouter_kit/src, built with
   -DSCOUTER_G1_NO_BLUEZ) through scouter_kit::g1::Transport.

   Swift supplies the link's actions as C callbacks (called on the library's
   Bluetooth thread) and reports link events with skios_link_*() from any
   thread. After skios_init() succeeds, draw with the core's C API
   (scouter_kit_c.h: sk_create_bitmap, sk_write, sk_draw, sk_flush, sk_g1_*). */
#ifndef SKIOS_H
#define SKIOS_H

#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

enum { SKIOS_CH_CMD = 0, SKIOS_CH_CTRL = 1 }; /* GATT …4401, …4402 */

typedef struct {
  void *context;
  /* Connect the arm (0 left, 1 right); report skios_link_up after the MTU
     exchange and the EVT (…4403) subscription. */
  void (*connect)(void *context, int arm);
  /* Write without response; return 0 only if the bytes can never go out. */
  int (*write)(void *context, int arm, int channel, const uint8_t *data, size_t n);
  void (*disconnect)(void *context, int arm);
  /* Drop the link, connect again after ms. */
  void (*hold)(void *context, int arm, int ms);
  /* Stop everything (deinit). */
  void (*stop)(void *context);
} skios_link;

/* Blocks until both present arms are ready (or timeout_ms). The link must
   stay valid until skios_deinit() returns. right_only / left_only: 0 both.
   Returns SK_G1_ERROR_* (0 = ready); error gets a message. */
int skios_init(const skios_link *link, int dx, int dy, int timeout_ms,
               int keep_sessions, int log, char *error, size_t error_size);
void skios_deinit(void);

/* Link events, any thread. */
void skios_link_up(int arm, int mtu);
void skios_link_down(int arm);
void skios_link_data(int arm, const uint8_t *data, size_t n);
void skios_link_found(int arm, const char *identifier);
void skios_link_problem(int error, const char *message);

/* Parses the arms' advertised manufacturer data (company 0xFFFF, as iOS gives
   it: the 2-byte company ID first). Returns 0 left, 1 right, -1 not an arm;
   *no_panel = 1 for a bench board. pair_id (may be NULL) gets the pair ID,
   NUL-terminated, cut to pair_id_size. */
int skios_arm_from_manufacturer_data(const uint8_t *data, size_t n,
                                     int *no_panel, char *pair_id,
                                     size_t pair_id_size);

#ifdef __cplusplus
}
#endif
#endif
