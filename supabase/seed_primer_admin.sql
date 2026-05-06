-- Reemplaza el correo por el usuario que ya creaste en Supabase Auth.
-- Ejecuta esto después de crear el usuario desde Authentication > Users.

insert into public.perfiles_admin (id, nombre, rol, activo)
select
  au.id,
  coalesce(au.email, 'Administrador principal'),
  'superadmin',
  true
from auth.users au
where au.email = 'admin@aliciastyles.com'
on conflict (id) do update set
  nombre = excluded.nombre,
  rol = excluded.rol,
  activo = excluded.activo;
