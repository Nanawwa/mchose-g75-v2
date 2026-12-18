/* G75 V2 (MCHOSE, BY/SH68F90A) default layout.
 * Matrix: 6 rows x 16 columns. Generated from the vendor 0xC500 key-event map
 * plus the M HUB layout-g75_v2 key coordinates. */
#include "kbdef.h"
#include "layout.h"
#include "user_layout.h"
#include "report.h"
#include <stdint.h>

#define _BASE 0
#define _FN   1

const uint16_t keymaps[][MATRIX_ROWS][MATRIX_COLS] = {
    [_BASE] = {
        { KC_ESC, KC_F1, KC_F2, KC_F3, KC_F4, KC_F5, KC_F6, KC_F7, KC_F8, KC_F9, KC_F10, KC_F11, KC_F12, KC_DEL, KC_NO, KC_HOME },
        { KC_GRV, KC_1, KC_2, KC_3, KC_4, KC_5, KC_6, KC_7, KC_8, KC_9, KC_0, KC_MINS, KC_EQL, KC_BSPC, KC_NO, KC_END },
        { KC_TAB, KC_Q, KC_W, KC_E, KC_R, KC_T, KC_Y, KC_U, KC_I, KC_O, KC_P, KC_LBRC, KC_RBRC, KC_BSLS, KC_NO, KC_PGUP },
        { KC_CAPS, KC_A, KC_S, KC_D, KC_F, KC_G, KC_H, KC_J, KC_K, KC_L, KC_SCLN, KC_QUOT, KC_NO, KC_ENT, KC_NO, KC_PGDN },
        { KC_LSFT, KC_Z, KC_X, KC_C, KC_V, KC_B, KC_N, KC_M, KC_COMM, KC_DOT, KC_SLSH, KC_NO, KC_NO, KC_RSFT, KC_UP, KC_MUTE },
        { KC_LCTL, KC_LGUI, KC_LALT, KC_NO, KC_NO, KC_SPC, KC_NO, KC_NO, MO(1), KC_RALT, KC_NO, KC_NO, KC_NO, KC_LEFT, KC_DOWN, KC_RGHT },
    },
    [_FN] = {
        { FACTORY_RST, KC_BRID, KC_BRIU, _______, _______, _______, _______, KC_MPRV, KC_MPLY, KC_MNXT, KC_MUTE, KC_VOLD, KC_VOLU, KC_INS, KC_NO, KC_PSCR },
        { RF_PAIR, LNK_BT1, LNK_BT2, LNK_BT3, _______, _______, _______, _______, _______, _______, _______, _______, CLR_NEXT, _______, KC_NO, KC_SCRL },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, FX_NEXT, KC_NO, KC_PAUS },
        { _______, OS_WIN, OS_MAC, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, BAT_SHOW, _______, _______, SIDE_BRI_DN, SIDE_BRI_UP, SIDE_COLOR, KC_NO, KC_NO, SIDE_MODE, BRI_UP, KC_NO },
        { _______, WIN_LOCK, _______, KC_NO, KC_NO, _______, KC_NO, KC_NO, _______, _______, KC_NO, KC_NO, KC_NO, SPD_DN, BRI_DN, SPD_UP },
    },
    [2] = {
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, KC_NO, _______, _______, KC_NO },
        { _______, _______, _______, KC_NO, KC_NO, _______, KC_NO, KC_NO, _______, _______, KC_NO, KC_NO, KC_NO, _______, _______, _______ },
    },
    [3] = {
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, _______, KC_NO, _______ },
        { _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, _______, KC_NO, KC_NO, _______, _______, KC_NO },
        { _______, _______, _______, KC_NO, KC_NO, _______, KC_NO, KC_NO, _______, _______, KC_NO, KC_NO, KC_NO, _______, _______, _______ },
    },
};
