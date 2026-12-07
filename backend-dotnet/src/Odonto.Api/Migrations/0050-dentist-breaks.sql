-- Pausa opcional dentro do expediente do dentista, como o intervalo de almoço.
-- Início e fim vêm juntos; a pausa fica estritamente dentro do expediente.
ALTER TABLE odonto.dentist_hours
    ADD COLUMN break_start int,
    ADD COLUMN break_end int,
    ADD CONSTRAINT dentist_hours_break CHECK (
        (break_start IS NULL AND break_end IS NULL)
        OR (break_start IS NOT NULL AND break_end IS NOT NULL
            AND break_start > opens AND break_end > break_start AND break_end < closes)
    );
