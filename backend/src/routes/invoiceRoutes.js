const express = require('express');
const router = express.Router();
const { getDb } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const {
  generateCircular78Xml,
  generateInvoicePdfBuffer,
  createInvoiceForOrder
} = require('../services/invoiceService');

// All invoice operations require authentication
router.use(authenticateToken);

/**
 * Helper to resolve invoice, order, and items with dual-lookup (by order_id or invoice id)
 */
function resolveInvoiceData(db, paramId) {
  const rawId = String(paramId || '').trim();
  if (!/^\d+$/.test(rawId)) return null;
  const numId = parseInt(rawId, 10);
  if (!Number.isSafeInteger(numId) || numId <= 0) return null;

  // 1. Try finding invoice by order_id or id
  let invoice = db.prepare('SELECT * FROM invoices WHERE order_id = ? OR id = ? LIMIT 1').get(numId, numId);
  let order = null;
  let items = [];

  if (invoice) {
    order = db.prepare('SELECT * FROM orders WHERE id = ?').get(invoice.order_id);
    items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(invoice.order_id);
  } else {
    // 2. If invoice record is missing, check if order exists to auto-provision
    order = db.prepare('SELECT * FROM orders WHERE id = ?').get(numId);
    if (order) {
      const provisioned = createInvoiceForOrder(db, order.id);
      invoice = provisioned.invoice;
      items = provisioned.items;
    }
  }

  if (!invoice || !order) return null;
  return { invoice, order, items };
}

/**
 * 1. GET /api/invoices/:orderId/xml - Circular 78 XML E-Invoice Export (FR10)
 */
router.get('/:orderId/xml', (req, res, next) => {
  try {
    const db = getDb();
    const resolved = resolveInvoiceData(db, req.params.orderId);

    // Boundary B16: Return 404 for non-existent order/invoice
    if (!resolved) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy hóa đơn điện tử cho đơn hàng yêu cầu',
        code: 'INVOICE_NOT_FOUND'
      });
    }

    const { invoice, order, items } = resolved;

    // Boundary B17: Customer cannot access another customer's invoice
    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    const isOwner = order.user_id === req.user.id;

    if (!isStaffOrAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền truy cập hoặc tải hóa đơn điện tử này',
        code: 'ACCESS_DENIED'
      });
    }

    // Ensure valid Circular 78 XML
    let xml = invoice.xml_content;
    if (!xml || !xml.includes('<DLHDon') || !xml.includes('<DSCKS>')) {
      xml = generateCircular78Xml(invoice, order, items);
      db.prepare('UPDATE invoices SET xml_content = ? WHERE id = ?').run(xml, invoice.id);
    }

    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="HoaDon_TT78_${invoice.invoice_number}.xml"`);
    res.status(200).send(xml);
  } catch (err) {
    next(err);
  }
});

/**
 * 2. GET /api/invoices/:orderId/pdf - ISO PDF 1.4 Binary E-Invoice Export (FR10)
 */
router.get('/:orderId/pdf', (req, res, next) => {
  try {
    const db = getDb();
    const resolved = resolveInvoiceData(db, req.params.orderId);

    // Boundary B16: Return 404 for non-existent order/invoice
    if (!resolved) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy hóa đơn điện tử cho đơn hàng yêu cầu',
        code: 'INVOICE_NOT_FOUND'
      });
    }

    const { invoice, order, items } = resolved;

    // Boundary B17: Customer cannot access another customer's invoice
    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    const isOwner = order.user_id === req.user.id;

    if (!isStaffOrAdmin && !isOwner) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền truy cập hoặc tải hóa đơn điện tử này',
        code: 'ACCESS_DENIED'
      });
    }

    const pdfBuffer = generateInvoicePdfBuffer(invoice, order, items);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="HoaDon_${invoice.invoice_number}.pdf"`);
    res.setHeader('Content-Length', pdfBuffer.length);
    res.status(200).end(pdfBuffer);
  } catch (err) {
    next(err);
  }
});

/**
 * 3. GET /api/invoices/:orderId - JSON Invoice Details
 */
router.get('/:orderId', (req, res, next) => {
  try {
    const db = getDb();
    const resolved = resolveInvoiceData(db, req.params.orderId);

    if (!resolved) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy hóa đơn điện tử cho đơn hàng yêu cầu',
        code: 'INVOICE_NOT_FOUND'
      });
    }

    const { invoice, order, items } = resolved;

    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    if (!isStaffOrAdmin && order.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền truy cập hóa đơn này',
        code: 'ACCESS_DENIED'
      });
    }

    res.json({
      success: true,
      invoice: {
        ...invoice,
        order,
        items
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
