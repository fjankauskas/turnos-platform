import { Controller, Delete, Get, Header, Param, Query, Req, UseGuards } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { OrgGuard, Roles } from '../auth/org.guard';
import { audit } from '../common/audit';

const csv = (rows: any[][]) => rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`).join(',')).join('\n'); // evita inyección de fórmulas

/** Derechos sobre los datos: exportación y anonimización (conserva estadísticas, elimina datos personales). */
@Controller('orgs/:orgId') @UseGuards(OrgGuard)
export class DataController {
  constructor(private db: PrismaService) {}
  @Get('export/appointments.csv') @Roles('OWNER', 'ADMIN') @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportAppts(@Param('orgId') o: string, @Query('from') from: string, @Query('to') to: string, @Req() r: any) {
    const a = await this.db.appointment.findMany({ where: { organizationId: o, startsAt: { gte: new Date(from), lt: new Date(to) } }, include: { customer: true, professional: true }, orderBy: { startsAt: 'asc' } });
    await audit(this.db, { organizationId: o, userId: r.user.id, action: 'export.appointments', meta: { count: a.length } });
    return csv([['Inicio (UTC)', 'Servicio', 'Profesional', 'Estado', 'Cliente', 'Teléfono', 'Correo'], ...a.map((x) => [x.startsAt.toISOString(), x.serviceName, x.professional.name, x.status, x.customer.name, x.customer.phone, x.customer.email])]);
  }
  @Delete('customers/:id') @Roles('OWNER', 'ADMIN')
  async anonymize(@Param('orgId') o: string, @Param('id') id: string, @Req() r: any) {
    const c = await this.db.customer.findFirst({ where: { id, organizationId: o } }); if (!c) return { ok: true };
    await this.db.$transaction([
      this.db.customer.update({ where: { id }, data: { name: 'Cliente eliminado', phone: `eliminado-${id}`, email: null, consentEmail: false, consentWhatsapp: false } }),
      this.db.appointment.updateMany({ where: { customerId: id }, data: { customerNotes: null } }),
      this.db.notificationJob.updateMany({ where: { appointment: { customerId: id }, status: 'PENDING' }, data: { status: 'FAILED', lastError: 'cliente anonimizado', payload: {}, recipient: 'eliminado' } })]);
    await audit(this.db, { organizationId: o, userId: r.user.id, action: 'customer.anonymize', entity: 'Customer', entityId: id });
    return { ok: true };
  }
}
