#include "kbdef.h"
#include "kb.h"
#include "report.h"
#include "usb.h"
#include "tick.h"

void kb_send_report(__xdata report_keyboard_t *report)
{
    usb_send_report(report);
}

void kb_send_nkro(__xdata report_nkro_t *report)
{
    usb_send_nkro(report);
}

void kb_send_extra(__xdata report_extra_t *report)
{
    usb_send_extra(report);
}

bool kb_process_record(uint16_t keycode, bool key_pressed)
{
    switch (keycode) {
        case QK_BOOT:
#ifdef ISP_ENABLE
            if (key_pressed) usb_request_isp();
#endif
            return false;
        default:
            return true;
    }
}

/*
 * Bring-up safety net: if the USB stack never reaches the configured state,
 * return to the resident ISP bootloader so the board can still be recovered
 * with sinowisp. The stock bootloader is preserved and supports the 0xFF00
 * software entry. Remove this once the port has been verified on hardware.
 */
void kb_update_switches(void)
{
#ifdef ISP_ENABLE
    static __bit          started;
    static __bit          done;
    static __xdata uint16_t start;

    if (done) {
        return;
    }
    if (usb_is_configured()) {
        done = 1;
        return;
    }
    if (!started) {
        start   = timer_read();
        started = 1;
        return;
    }
    if ((uint16_t)(timer_read() - start) > 15000u) {
        done = 1;
        usb_request_isp();
    }
#endif
}
