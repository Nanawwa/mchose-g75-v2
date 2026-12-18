#pragma once

#include "sh68f90.h"
#include "keycodes.h"
#include <stdint.h>
#include <stdbool.h>

/*
 * MCHOSE G75 V2 (BY / SH68F90A)
 *
 *   MCU      SinoWealth SH68F90A
 *   USB      3837:3016 (BY vendor)
 *   Wireless Beken BK3632 on EUART0 (not enabled in this lighting build)
 *
 * This is the G75 V2 lighting/VialRGB board, built from the verified minimal
 * G75 V2 board and the AULA F75 18-channel PWM effect engine. Only the wired
 * lighting path is enabled here; RF and the encoder map are not yet ported.
 */
/* -------------------------------------------------------------------------
 * Matrix
 *
 * G75 V2: 6 rows x 16 columns. 81 physical keys occupy 81 of the 96 key-LED
 * slots (16 cols x 6 rows); 15 slots are gaps under the larger keys. The key
 * matrix shares the 16 column-select pins with LED multiplexing; column 15 is
 * P4.5. The key map and pinout are the hardware-verified minimal-G75 values.
 * ------------------------------------------------------------------------- */
#define MATRIX_ROWS 6
#define MATRIX_COLS 16
/* #define SIGNALRGB_ENABLE 1 */
#define LED_CUSTOM_COLOR_WHEEL 1

/* Rows: inputs with pull-ups, active low. */
#define KB_R0_P7_0 _P7_0
#define KB_R1_P7_1 _P7_1
#define KB_R2_P7_2 _P7_2
#define KB_R3_P7_3 _P7_3
#define KB_R4_P5_3 _P5_3
#define KB_R5_P5_4 _P5_4

#define KB_R0 P7_0
#define KB_R1 P7_1
#define KB_R2 P7_2
#define KB_R3 P7_3
#define KB_R4 P5_3
#define KB_R5 P5_4

/* Columns: outputs, active low. */
#define KB_C0_P6_0  _P6_0
#define KB_C1_P6_1  _P6_1
#define KB_C2_P6_2  _P6_2
#define KB_C3_P6_3  _P6_3
#define KB_C4_P6_4  _P6_4
#define KB_C5_P6_5  _P6_5
#define KB_C6_P6_6  _P6_6
#define KB_C7_P6_7  _P6_7
#define KB_C8_P5_0  _P5_0
#define KB_C9_P5_1  _P5_1
#define KB_C10_P5_2 _P5_2
#define KB_C11_P5_7 _P5_7
#define KB_C12_P4_0 _P4_0
#define KB_C13_P4_2 _P4_2
#define KB_C14_P4_3 _P4_3
#define KB_C15_P4_5 _P4_5

#define KB_C0  P6_0
#define KB_C1  P6_1
#define KB_C2  P6_2
#define KB_C3  P6_3
#define KB_C4  P6_4
#define KB_C5  P6_5
#define KB_C6  P6_6
#define KB_C7  P6_7
#define KB_C8  P5_0
#define KB_C9  P5_1
#define KB_C10 P5_2
#define KB_C11 P5_7
#define KB_C12 P4_0
#define KB_C13 P4_2
#define KB_C14 P4_3
#define KB_C15 P4_5

#define KB_C_P4_MASK (uint8_t)(KB_C12_P4_0 | KB_C13_P4_2 | KB_C14_P4_3 | KB_C15_P4_5)
#define KB_C_P5_MASK (uint8_t)(KB_C8_P5_0 | KB_C9_P5_1 | KB_C10_P5_2 | KB_C11_P5_7)
#define KB_C_P6_MASK (uint8_t)0xff
#define KB_R_P5_MASK (uint8_t)(KB_R4_P5_3 | KB_R5_P5_4)
#define KB_R_P7_MASK (uint8_t)(KB_R0_P7_0 | KB_R1_P7_1 | KB_R2_P7_2 | KB_R3_P7_3)

#define LED_SUBFRAMES_PER_SCAN  MATRIX_COLS
#define MATRIX_INTERLEAVED_SCAN 1

/*
 * Per-column key state snapshot, bit N = row N pressed.
 * Fed by the scan hooks in `user_matrix.c`, consumed by the reactive engine:
 * `matrix.c` keeps its array private and its hooks do not pass the position,
 * whereas our own hooks do see it.
 */
#if !defined(MATRIX_INTERLEAVED_SCAN) || !defined(NO_AUTOTYPE)
uint8_t user_matrix_pressed(uint8_t col);
#endif

/* Ten brightness steps: the factory gain table at CODE 0x2937 has ten entries
 * (00 08 10 18 20 28 32 3c 46 50), bounded by CODE[0xA8D5+effect] = 9. */
#define LED_BRIGHTNESS_LEVELS 10

/* -------------------------------------------------------------------------
 * Wireless link
 *
 * The NuPhy Air60 talks to its BK3632 over bit-banged SPI (RF_BB_SPI_*,
 * src/platform/bb_spi.c). The AULA F75 does NOT work like that: its factory
 * firmware uses EUART0 (vector 13, SCON 0xD8 / SBUF 0xAA), in half-duplex --
 * the ISR toggles pin direction via P0CR and then P0.2.
 *
 * Consequence: src/platform/bk3632/rf_controller.c is NOT reusable as-is
 * for this keyboard. The EUART0 transport was therefore written separately in
 * aula_rf.c, and meson.build declares 'wireless': 'euart0' for this keyboard.
 *
 * Connection selector, three positions (established by fcn.000084E9):
 *   P0.3 = 0            -> 2.4 GHz (dongle)
 *   P0.3 = 1, P0.4 = 1  -> USB wired
 *   P0.3 = 1, P0.4 = 0  -> Bluetooth, slot selected by LNK_BT1..3
 * P4.7 is the "module ready" line. P4.4 is VBUS; P7.6/P7.7 are charger
 *
 * STATUS: transcribed from disassembly, then CONFIRMED ON DEVICE -- typing via
 * the 2.4 GHz dongle and Bluetooth pairing. The initial failure was not in the
 * driver: `tick.c` scans the entire matrix inside the Timer2 ISR (~320 us) and,
 * at 260,870 baud, a byte arrives every 38 us with no FIFO on SBUF. At equal
 * priority EUART0 could not preempt and dropped eight bytes per scan.
 * `rf_uart_init()` therefore sets `IPH1/IPL1 |= _ES0`, like the factory
 * firmware (IPH1=0x42, IPL1=0x41). The RF_DIAG keycode stays: it is the tool
 * that revealed this, and the only one usable on battery.
 * ------------------------------------------------------------------------- */

enum custom_keycodes {
    FX_NEXT = SAFE_RANGE, /* next RGB effect */
    FX_PREV,              /* previous RGB effect */
    BRI_UP,               /* brightness + */
    BRI_DN,               /* brightness - */
    SPD_UP,               /* speed + */
    SPD_DN,               /* speed - */
    CLR_NEXT,             /* next color: 0-6 fixed, 7 rainbow */
    DIR_TOG,              /* scroll direction: factory bit 0x23 */

    /*
     * Bluetooth slots. The transport itself comes from the slide switch, not
     * from a key: these three ONLY select the slot, like command 0x01 in the
     * factory firmware. Pressing the already-active slot restarts pairing --
     * which is what the factory firmware does when bit 0x2C.5 is set (flag 1
     * of command 0x01, fcn.0000870C).
     */
    LNK_BT1,
    LNK_BT2,
    LNK_BT3,

    /*
     * Pairing restart, on `Fn + \`` -- the position of the factory shortcut
     * (key 0x08 of dispatcher 0x4136, arm 0x426A).
     *
     * DELIBERATE DIVERGENCE: the factory arm requires the 2.4 GHz transport
     * and therefore only re-pairs the dongle. Here the command is sent with
     * `rf_link_slot()`, which returns the slot of the CURRENT transport: the
     * same key re-pairs the dongle in 2.4 GHz mode and the active slot in
     * Bluetooth mode. No-op in wired mode.
     */
    RF_PAIR,

    /*
     * Radio diagnostic overlay on keys `1` to `0`. Wireless fails when the
     * keyboard is on battery with USB unplugged: the HID console does not
     * exist in that setup, whereas the LEDs do.
     */
    RF_DIAG,

    /*
     * "Auto-typing" mode, on `Fn + Space` AND `Fn + encoder press`.
     * Types a random letter then deletes it with Backspace, every 1 s +/- 500 ms,
     * until any key stops it. No factory equivalent. See `aula_macro.c`.
     */
    MACRO_TG,

    /*
     * Battery level overlay on keys `1` to `0` (row 1, cols 1 to 10).
     * Shows 1-10 keys in green/yellow/red for ~3 seconds on demand.
     */
    BAT_SHOW,

    /*
     * Stock firmware shortcuts recovered from dispatcher 0x412C:
     *   WIN_LOCK    0x01  Win key lock toggle
     *   WASD_SWAP   0x1C  WASD <-> Arrow keys swap toggle
     *   OS_WIN      0x18  Windows OS mode (standard Alt/Gui)
     *   OS_ANDROID  0x19  Android OS mode (standard Alt/Gui)
     *   OS_MAC      0x1A  Mac OS mode (swaps LAlt <-> LGui)
     *   OS_IOS      0x1B  iOS OS mode (swaps LAlt <-> LGui)
     *   FACTORY_RST 0x04  Reset settings, VIA keymap & macros (hold ~2s)
     */
    WIN_LOCK,
    WASD_SWAP,
    OS_WIN,
    OS_ANDROID,
    OS_MAC,
    OS_IOS,
    FACTORY_RST,

    /* Indicator toggles (the VIA custom menu has them too; Vial has no menu):
     * the Esc/F1 status LED, the Caps Lock LED, charging / low battery. */
    IND_STATUS,
    IND_CAPS,
    IND_CHARGE,

    /*
     * G75 V2 circular/side indicator light (experimental overlay on the 10
     * non-key cells of the 16x6 grid). Mode cycle: pass-through, RainbowCycle,
     * Constant On, Breath, Off. The extra pass-through state is a development
     * escape so the main lighting engine can be restored without a reflash.
     */
    SIDE_MODE,
    SIDE_COLOR,
    SIDE_BRI_UP,
    SIDE_BRI_DN,
    SIDE_SPD_UP,
    SIDE_SPD_DN,
    SIDE_TOG,

    KB_SAFE_RANGE,
};

#ifdef RF_EUART0
/* VIA layout options (`labels` in vial.json), used for the sleep settings. */
#    define KB_LAYOUT_OPTIONS 1
uint8_t kb_layout_options(void);
void    kb_set_layout_options(uint8_t options);
#endif
