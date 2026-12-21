-- Removes redundant permissive UPDATE policy with recursive profiles subqueries (42P17).
-- Own-row access, restrictive account approval and sensitive-field/identity guards stay unchanged.
DROP POLICY IF EXISTS users_can_update_safe_own_profile ON public.profiles;
