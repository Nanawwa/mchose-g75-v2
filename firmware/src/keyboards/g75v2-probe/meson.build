kb_dir = meson.current_source_dir()

keyboards += {
    'g75v2-probe' : {
        'dir' : kb_dir,
        'platform' : 'sh68f90',
        'src' : files(
            'user_matrix.c',
            'user_sleep.c',
            'kb.c',
        ),
        'layouts' : {
            'default' : {
                'dir' : kb_dir / 'layouts/default',
                'src' : files('layouts/default/layout.c'),
            },
        },
        'options' : {
            'vendor_id' : '0x3837',
            'product_id' : '0x3016',
            'manufacturer' : 'MCHOSE',
            'product' : 'MCHOSE G75 V2 Probe',
            'vial_uid' : 'c7a4e2195d3b8f06',
            'vial_unlock_rows' : '0,3',
            'vial_unlock_cols' : '0,13',
        },
    },
}
