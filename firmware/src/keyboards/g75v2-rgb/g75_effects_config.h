#pragma once

/*
 * G75 V2 compile-time effect selection.
 *
 * Set a flag to 0 to remove that effect's renderer, VialRGB entries and
 * Fn-cycle slot from the firmware. The web driver already filters its effect
 * library by the ids the device reports, so removed effects disappear there
 * automatically after flashing.
 *
 * The four new vendor effects (ids 100-103) are the optional engines. The
 * original 28 VialRGB ids remain available; they are mapped onto the AULA
 * engine modes. Disabling a flag frees ROM for sleep and other features.
 * The same switches are Meson options: -Dfx_knight=false, -Dfx_meteor=false.
 */
#ifndef G75_FX_KNIGHT
#    define G75_FX_KNIGHT 1
#endif

#ifndef G75_FX_METEOR
#    define G75_FX_METEOR 1
#endif
