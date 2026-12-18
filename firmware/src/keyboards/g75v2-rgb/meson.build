euart0_args = ['-DRF_EUART0=1']
if get_option('rf_debug_keep_usb')
    euart0_args += '-DRF_DEBUG_KEEP_USB=1'
endif
if not get_option('rf_safe_usb')
    euart0_args += '-DG75_SAFE_USB_ON_VBUS=0'
endif

wireless_modules += {
    'g75_euart0' : {
        'src' : files('aula_rf.c'),
        'inc' : [],
        'args' : euart0_args,
    },
}

kb_dir = meson.current_source_dir()

keyboards += {
    'g75v2-rgb' : {
        'dir' : kb_dir,
        'platform' : 'sh68f90',
        'src' : files(
            'user_matrix.c',
            'user_init.c',
            'user_sleep.c',
            'kb.c',
            'aula_rgb.c',
            'aula_fx.c',
            'aula_encoder.c',
            'aula_macro.c',
            'aula_status.c',
            'aula_vialrgb.c',
        ),
        'layouts' : {
            'default' : {
                'dir' : kb_dir / 'layouts/default',
                'src' : files(
                    'layouts/default/indicators.c',
                    'layouts/default/layout.c',
                ),
            },
        },
        'options' : {
            'vendor_id' : '0x3837',
            'product_id' : '0x3016',
            'manufacturer' : 'MCHOSE',
            'product' : 'MCHOSE G75 V2',
            'wireless' : 'g75_euart0',
            'led_rows' : '6',
            'led_cols' : '16',
            'led_cx2' : '15',
            'led_cy2' : '5',
            'vial_uid' : 'c7a4e2195d3b8f06',
            'vial_unlock_rows' : '0,3',
            'vial_unlock_cols' : '0,13',
            'vialrgb' : 'true',
        },
    },
}
