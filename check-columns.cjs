const { PrismaClient } = require("@prisma/client");

const db = new PrismaClient();

async function main() {
  const columns = await db.$queryRaw`
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'Organization'
    ORDER BY ordinal_position
  `;

  console.log(columns);
}

main()
  .catch(console.error)
  .finally(() => db.$disconnect());

