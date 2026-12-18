#include "kbdef.h"
#include "user_init.h"
#include "user_matrix.h"
#include "gpio.h"

/*
 * GPIO setup copied from the stock G75 V2 initialisation at 0xA86F.
 *
 * Differences from the AULA F75 are deliberate:
 *   - P0CR = 0x04 (only P0.2 is driven; P0.3/4/7 are inputs)
 *   - P4CR = 0x6F (P4.1 and P4.5 are outputs; P4.5 is matrix column 15)
 * Everything else matches the AULA F75 port.
 *
 * RGB PWM and the radio are not initialised in this stage. P1/P2/P3 are
 * driven low so the LED sinks stay off while the keyboard is being brought up.
 */

void user_gpio_init(void)
{
    /* Port latches first: columns deselected, LED sinks off, wheel/radio
     * pins parked in the same state as the stock firmware. */
    GPIO_WRITE(0, 0x04);
    GPIO_WRITE(1, 0x00);
    GPIO_WRITE(2, 0x00);
    GPIO_WRITE(3, 0x00);
    GPIO_WRITE(4, 0x6d);
    GPIO_WRITE(5, 0x87);
    GPIO_WRITE(6, 0xff);
    GPIO_WRITE(7, 0x00);

    GPIO_DIR_WRITE(0, 0x04);
    GPIO_DIR_WRITE(1, 0x3f);
    GPIO_DIR_WRITE(2, 0x3f);
    GPIO_DIR_WRITE(3, 0x3f);
    GPIO_DIR_WRITE(4, 0x6f);
    GPIO_DIR_WRITE(5, 0x87);
    GPIO_DIR_WRITE(6, 0xff);
    GPIO_DIR_WRITE(7, 0x60);

    GPIO_PULLUP_WRITE(0, 0xf8);
    GPIO_PULLUP_WRITE(1, 0x3f);
    GPIO_PULLUP_WRITE(2, 0x3f);
    GPIO_PULLUP_WRITE(3, 0x3f);
    GPIO_PULLUP_WRITE(4, 0x6f);
    GPIO_PULLUP_WRITE(5, 0x9f);
    GPIO_PULLUP_WRITE(6, 0xff);
    GPIO_PULLUP_WRITE(7, 0xdf);
}

void user_init(void)
{
    user_gpio_init();
}
