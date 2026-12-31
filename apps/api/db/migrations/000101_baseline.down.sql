DO $$
BEGIN
    RAISE EXCEPTION 'the baseline cannot be rolled back; recreate the database or restore a backup'
        USING ERRCODE = 'feature_not_supported';
END;
$$;
