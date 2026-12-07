import { jsPDF } from 'jspdf';
import type { BusinessAccount, GasOrder, Invoice, Language } from '../types/oilcom';

export interface OrderReceiptMeta {
  stationName?: string;
  attendantName?: string;
  createdAtLabel?: string;
}

export function getReceiptVerificationCode(orderNumber: string): string {
  const clean = orderNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return `OIL-VER-${clean.slice(-8) || '000001'}`;
}

function drawOilcomPdfHeader(
  doc: jsPDF,
  subtitle: string,
  height = 94
): void {
  // Official OILCOM Blue Header
  doc.setFillColor(11, 42, 111);
  doc.rect(0, 0, 595, height, 'F');

  // Tri-color OILCOM Top Accent Stripe (Blue / Red / Yellow)
  doc.setFillColor(37, 99, 235);
  doc.rect(0, 0, 198, 5, 'F');
  doc.setFillColor(217, 32, 39);
  doc.rect(198, 0, 199, 5, 'F');
  doc.setFillColor(245, 184, 0);
  doc.rect(397, 0, 198, 5, 'F');

  doc.setTextColor(245, 184, 0);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('OILCOM SUPER APP', 40, 44);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(subtitle, 40, 68);
}

export function downloadOrderReceiptPdf(
  order: Pick<
    GasOrder,
    | 'orderNumber'
    | 'customerName'
    | 'customerPhone'
    | 'fulfillmentType'
    | 'orderKind'
    | 'deliveryAddress'
    | 'itemsSummary'
    | 'totalTzs'
    | 'paymentMethod'
    | 'paymentStatus'
    | 'status'
    | 'voucherCode'
    | 'discountTzs'
    | 'isEmergency'
    | 'emergencyFeeTzs'
    | 'vehicleDetails'
    | 'attendantName'
  >,
  lang: Language = 'sw',
  meta?: OrderReceiptMeta
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const verifyCode = getReceiptVerificationCode(order.orderNumber);

  drawOilcomPdfHeader(
    doc,
    lang === 'sw'
      ? 'Risiti Rasmi ya Kidijitali — Huduma Zote za Oilcom, Sehemu Moja'
      : 'Official Digital Receipt — OILCOM Energy & LPG Ecosystem',
    92
  );

  doc.setTextColor(11, 42, 111);
  doc.setFontSize(15);
  doc.setFont('helvetica', 'bold');
  doc.text(`RECEIPT / RISITI: ${order.orderNumber}`, 40, 132);

  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(`Verify Ref: ${verifyCode}`, 415, 132);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  let infoY = 154;
  if (meta?.createdAtLabel) {
    doc.text(`Date / Tarehe: ${meta.createdAtLabel}`, 40, infoY);
    infoY += 16;
  }
  doc.text(`Customer: ${order.customerName}`, 40, infoY);
  infoY += 16;
  doc.text(`Phone: ${order.customerPhone || '-'}`, 40, infoY);
  infoY += 16;
  doc.text(
    `Service: ${order.fulfillmentType.toUpperCase()} (${order.orderKind.toUpperCase()})${order.isEmergency ? ' · EMERGENCY FUEL' : ''}`,
    40,
    infoY
  );
  infoY += 16;
  if (meta?.stationName) {
    doc.text(`Station / Hub: ${meta.stationName}`, 40, infoY);
    infoY += 16;
  }
  doc.text(`Address: ${order.deliveryAddress}`, 40, infoY, { maxWidth: 500 });
  infoY += 16;
  if (order.vehicleDetails) {
    doc.text(`Vehicle: ${order.vehicleDetails}`, 40, infoY);
    infoY += 16;
  }
  const staffLabel = meta?.attendantName || order.attendantName;
  if (staffLabel) {
    doc.text(`Attendant / Driver: ${staffLabel}`, 40, infoY);
    infoY += 16;
  }
  doc.text(
    `Payment: ${order.paymentMethod.replace(/_/g, ' ').toUpperCase()} · ${order.paymentStatus.toUpperCase()}`,
    40,
    infoY
  );
  infoY += 16;
  doc.text(`Order Status: ${order.status.toUpperCase()}`, 40, infoY);
  infoY += 20;

  doc.setDrawColor(215, 223, 235);
  doc.line(40, infoY, 555, infoY);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 42, 111);
  doc.text('Items / Bidhaa', 40, infoY + 22);
  doc.text('Amount (TZS)', 440, infoY + 22);
  doc.line(40, infoY + 32, 555, infoY + 32);

  const discount = Math.max(0, Number(order.discountTzs) || 0);
  const emergencyFee =
    order.isEmergency && Number.isFinite(order.emergencyFeeTzs)
      ? Math.max(0, Number(order.emergencyFeeTzs) || 0)
      : 0;
  const itemsSubtotal = Math.max(0, order.totalTzs + discount - emergencyFee);

  let rowY = infoY + 56;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.text(order.itemsSummary, 40, rowY, { maxWidth: 380 });
  doc.text(`TZS ${itemsSubtotal.toLocaleString('en-US')}`, 440, rowY);
  rowY += 28;

  if (emergencyFee > 0) {
    doc.text('Emergency Roadside Dispatch Fee', 40, rowY);
    doc.text(`TZS ${emergencyFee.toLocaleString('en-US')}`, 440, rowY);
    rowY += 24;
  }

  if (discount > 0) {
    doc.setTextColor(217, 32, 39);
    doc.text(
      `Rewards Voucher Discount${order.voucherCode ? ` (${order.voucherCode})` : ''}`,
      40,
      rowY
    );
    doc.text(`- TZS ${discount.toLocaleString('en-US')}`, 440, rowY);
    rowY += 24;
  }

  doc.setDrawColor(215, 223, 235);
  doc.line(40, rowY, 555, rowY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 42, 111);
  doc.text('TOTAL / JUMLA', 40, rowY + 24);
  doc.text(`TZS ${order.totalTzs.toLocaleString('en-US')}`, 440, rowY + 24);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `OILCOM SUPER APP Digital Receipt (${verifyCode}). Keep for verification & support.`,
    40,
    780
  );

  doc.save(`OILCOM-Receipt-${order.orderNumber}.pdf`);
}

export function downloadInvoicePdf(
  invoice: Invoice,
  business?: BusinessAccount | null
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });

  drawOilcomPdfHeader(
    doc,
    'Huduma Zote za Oilcom, Sehemu Moja — Corporate B2B Invoice',
    96
  );

  doc.setTextColor(11, 42, 111);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(`TAX INVOICE: ${invoice.invoiceNumber}`, 40, 136);

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(`Order Reference: ${invoice.orderId}`, 40, 158);
  doc.text(`Due Date: ${invoice.dueDate}`, 40, 174);
  doc.text(`Status: ${invoice.status.toUpperCase()}`, 40, 190);

  if (business) {
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(11, 42, 111);
    doc.text('Billed To:', 340, 136);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(business.companyName, 340, 154);
    doc.text(`TIN: ${business.tinNumber}`, 340, 170);
    doc.text(business.contactEmail, 340, 186);
    doc.text(business.contactPhone, 340, 202);
  }

  doc.setDrawColor(215, 223, 235);
  doc.line(40, 224, 555, 224);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 42, 111);
  doc.text('Description', 40, 248);
  doc.text('Amount (TZS)', 440, 248);
  doc.line(40, 258, 555, 258);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  doc.text(`Bulk Fuel / Lubricant Supply (Order ${invoice.orderId})`, 40, 282);
  doc.text(`TZS ${invoice.amountTzs.toLocaleString('en-US')}`, 440, 282);

  doc.text('Applicable VAT (18% Configurable Placeholder)', 40, 306);
  doc.text(`TZS ${invoice.taxTzs.toLocaleString('en-US')}`, 440, 306);

  doc.line(40, 326, 555, 326);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(11, 42, 111);
  doc.text('TOTAL DUE', 40, 350);
  doc.text(`TZS ${invoice.totalTzs.toLocaleString('en-US')}`, 440, 350);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Generated by OILCOM SUPER APP B2B Portal. Figures use configurable platform tax/price settings.',
    40,
    780
  );

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

export function downloadBusinessStatementPdf(
  business: BusinessAccount,
  invoices: Invoice[]
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  drawOilcomPdfHeader(
    doc,
    `${business.companyName} · TIN ${business.tinNumber} — Corporate Account Statement`,
    86
  );

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.text(
    `Credit Limit: TZS ${business.creditLimitTzs.toLocaleString('en-US')}   |   Credit Used: TZS ${business.creditUsedTzs.toLocaleString('en-US')}   |   Terms: Net ${business.paymentTermsDays} Days`,
    40,
    116
  );

  let y = 148;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(11, 42, 111);
  doc.text('Invoice #', 40, y);
  doc.text('Due Date', 200, y);
  doc.text('Status', 320, y);
  doc.text('Total (TZS)', 440, y);
  y += 10;
  doc.line(40, y, 555, y);
  y += 18;

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(30, 41, 59);
  invoices.forEach((inv) => {
    if (y > 750) {
      doc.addPage();
      y = 50;
    }
    doc.text(inv.invoiceNumber, 40, y);
    doc.text(inv.dueDate, 200, y);
    doc.text(inv.status.toUpperCase(), 320, y);
    doc.text(inv.totalTzs.toLocaleString('en-US'), 440, y);
    y += 20;
  });

  doc.save(`OILCOM-Statement-${business.tinNumber}.pdf`);
}
