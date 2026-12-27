import "dotenv/config";
import { randomBytes } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/password";

const plans = [
  {
    code: "DATA_MINI",
    name: "Data Mini",
    description: "1,000 MB internet",
    type: "DATA",
    pricePaisa: 3900,
    dataMb: 1000,
    validityDays: 7,
  },
  {
    code: "DATA_PLUS",
    name: "Data Plus",
    description: "5,000 MB internet",
    type: "DATA",
    pricePaisa: 12900,
    dataMb: 5000,
    validityDays: 30,
  },
  {
    code: "VOICE_MINI",
    name: "Voice Mini",
    description: "50 voice minutes",
    type: "VOICE",
    pricePaisa: 2900,
    voiceSeconds: 3000,
    validityDays: 7,
  },
  {
    code: "VOICE_PLUS",
    name: "Voice Plus",
    description: "200 voice minutes",
    type: "VOICE",
    pricePaisa: 9900,
    voiceSeconds: 12000,
    validityDays: 30,
  },
  {
    code: "SMS_PACK",
    name: "SMS Pack",
    description: "100 SMS",
    type: "SMS",
    pricePaisa: 1900,
    smsCount: 100,
    validityDays: 7,
  },
  {
    code: "COMBO_STARTER",
    name: "Combo Starter",
    description: "1GB, 50 minutes and 50 SMS",
    type: "COMBO",
    pricePaisa: 4900,
    dataMb: 1000,
    voiceSeconds: 3000,
    smsCount: 50,
    validityDays: 7,
  },
] as const;

async function seedPlans() {
  for (const plan of plans) {
    await prisma.packagePlan.upsert({
      where: { code: plan.code },
      update: {},
      create: plan,
    });
  }

  console.log("Demo packages ready.");
}

async function seedOperator() {
  const email = "operator@simflow.test";

  const existing = await prisma.account.findUnique({
    where: { email },
  });

  if (existing) return;

  const password = randomBytes(18).toString("base64url");

  await prisma.account.create({
    data: {
      name: "SIMFlow Operator",
      email,
      passwordHash: await hashPassword(password),
      role: "OPERATOR",
    },
  });

  console.log("\nOperator Account:");
  console.log("Email:", email);
  console.log("Password:", password);
}

async function seedCustomer(
  name: string,
  email: string,
  simNumber: string,
  rechargePaisa: number
) {
  const existing = await prisma.account.findUnique({
    where: { email },
  });

  if (existing) return;

  const password = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(password);

  await prisma.$transaction(
    async (tx) => {
      const account = await tx.account.create({
        data: {
          name,
          email,
          passwordHash,
          role: "CUSTOMER",
        },
      });

      const subscriber = await tx.subscriber.create({
        data: {
          accountId: account.id,
          simNumber,
          status: "ACTIVE",
          balancePaisa: rechargePaisa,
        },
      });

      const recharge = await tx.recharge.create({
        data: {
          subscriberId: subscriber.id,
          amountPaisa: rechargePaisa,
        },
      });

      await tx.balanceLedger.create({
        data: {
          subscriberId: subscriber.id,
          type: "RECHARGE",
          amountPaisa: rechargePaisa,
          balanceBeforePaisa: 0,
          balanceAfterPaisa: rechargePaisa,
          rechargeId: recharge.id,
        },
      });
    },
    {
      maxWait: 10000,
      timeout: 20000,
    }
  );

  console.log("\nCustomer Account:");
  console.log("Email:", email);
  console.log("Password:", password);
  console.log("SIM:", simNumber);
}

async function main() {
  await seedPlans();

  await seedOperator();

  await seedCustomer(
    "Demo Customer A",
    "customer1@simflow.test",
    "SIM-000001",
    25000
  );

  await seedCustomer(
    "Demo Customer B",
    "customer2@simflow.test",
    "SIM-000002",
    10000
  );

  console.log("\nSIMFlow seed completed successfully.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());