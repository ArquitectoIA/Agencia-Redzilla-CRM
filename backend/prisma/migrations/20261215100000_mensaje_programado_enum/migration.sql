-- El siguiente mensaje programado es un recordatorio de tipo texto (va en su propia migración: un valor nuevo de enum no se puede usar en la misma transacción).
ALTER TYPE "ReminderKind" ADD VALUE 'TEXT';
