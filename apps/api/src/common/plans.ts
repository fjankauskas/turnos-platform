export interface Plan { pros: number; services: number; monthlyAppts: number; whatsapp: boolean; payments: boolean; gcal: boolean; priceArs: number }
export const PLANS: Record<string, Plan> = {
  FREE: { pros: 1, services: 5, monthlyAppts: 60, whatsapp: false, payments: false, gcal: true, priceArs: 0 },
  PRO: { pros: 5, services: 30, monthlyAppts: 1000, whatsapp: true, payments: true, gcal: true, priceArs: +(process.env.PLAN_PRO_ARS ?? 15000) },
  PREMIUM: { pros: 50, services: 200, monthlyAppts: 100000, whatsapp: true, payments: true, gcal: true, priceArs: +(process.env.PLAN_PREMIUM_ARS ?? 40000) },
};
export const planOf = (name?: string) => PLANS[name ?? 'FREE'] ?? PLANS.FREE;
