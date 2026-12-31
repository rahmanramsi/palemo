SET LOCAL lock_timeout = '5s';

DROP TRIGGER tasks_signal_inbox ON tasks;
DROP FUNCTION palemo_signal_inbox_of_task();
