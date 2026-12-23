SET LOCAL lock_timeout = '5s';

ALTER TABLE tenants ADD COLUMN tone text NOT NULL DEFAULT 'forest'
    CONSTRAINT tenants_tone_check CHECK (tone IN (
        'forest', 'ocean', 'indigo', 'terracotta', 'slate',
        'gradient_aurora', 'gradient_ocean', 'gradient_sunset'));

GRANT UPDATE (tone) ON tenants TO palemo_app;
