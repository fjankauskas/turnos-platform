Generar el SQL base con: `npx prisma migrate dev --name init --create-only --schema prisma/schema.prisma`
y luego AGREGAR al final del archivo generado el contenido de `exclusion.sql` de esta carpeta.
