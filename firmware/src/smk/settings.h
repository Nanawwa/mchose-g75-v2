#pragma once

#include <stdint.h>
#include <stdbool.h>

typedef struct {
    uint8_t led_effect;
    uint8_t led_brightness;
    uint8_t led_speed;
    uint8_t led_color;
    uint8_t ul_effect;
    uint8_t ul_brightness;
    uint8_t ul_speed;
    uint8_t battery_indicator_on;
    uint8_t rf_link;
    /* G75 V2 experimental circular/side indicator state. Appended so the
     * existing field offsets stay stable; the NVM record length changes once
     * and old settings fall back to defaults. */
    uint8_t side_mode;
    uint8_t side_brightness;
    uint8_t side_speed;
    uint8_t side_color;
} user_settings_t;

extern user_settings_t user_settings;

bool settings_load(void);

void settings_save(void);

void settings_mark_dirty(void);

void settings_tick(void);

void settings_flush(void);

void settings_task(void);

void settings_save_pre(void);
void settings_save_post(void);

#if DEBUG == 1
void settings_dump(void);
#endif
