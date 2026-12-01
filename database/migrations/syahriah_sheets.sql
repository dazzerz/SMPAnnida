-- Migration: Syahriah Guru Bulanan (Flexible Sheet + Substitute Logs)
-- Jalankan file ini di Supabase SQL Editor untuk mengaktifkan penyimpanan cloud Syahriah Guru.

CREATE TABLE IF NOT EXISTS public.syahriah_sheets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    period_month INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
    period_year INTEGER NOT NULL CHECK (period_year BETWEEN 2020 AND 2100),
    teachers_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    substitute_logs_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_amount BIGINT NOT NULL DEFAULT 0,
    updated_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (period_month, period_year)
);

CREATE INDEX IF NOT EXISTS idx_syahriah_sheets_period
    ON public.syahriah_sheets (period_year DESC, period_month DESC);

ALTER TABLE public.syahriah_sheets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admin Full Access syahriah_sheets" ON public.syahriah_sheets;
CREATE POLICY "Admin Full Access syahriah_sheets"
ON public.syahriah_sheets
FOR ALL
USING (
    EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = auth.uid() AND role = 'admin'
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.user_roles
        WHERE user_id = auth.uid() AND role = 'admin'
    )
);
