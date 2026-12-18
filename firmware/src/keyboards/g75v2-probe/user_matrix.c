#include "kbdef.h"
#include "user_matrix.h"

/*
 * Probe board: deliberately no GPIOs driven and no matrix reads.
 * The SMK/Vial core, USB stack, and settings flash are exercised first.
 */
void user_matrix_cols_deselect_all(void) {}

void user_matrix_col_select(uint8_t col)
{
    (void)col;
}

void user_matrix_col_deselect(uint8_t col)
{
    (void)col;
}

uint8_t user_matrix_read_rows(void)
{
    return 0xff;
}
