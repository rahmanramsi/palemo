SET LOCAL lock_timeout = '5s';

DROP TABLE IF EXISTS tenant_file_usage;
DROP TABLE IF EXISTS stored_files;
DROP FUNCTION IF EXISTS stored_files_release_usage();
