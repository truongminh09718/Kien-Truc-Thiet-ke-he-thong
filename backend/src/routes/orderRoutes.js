const express = require('express');
const router = express.Router();
const crypto = require('node:crypto');
const { getDb, transaction } = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { createInvoiceForOrder } = require('../services/invoiceService');

// All order endpoints require authentication
router.use(authenticateToken);

/**
 * 1. POST /api/orders - Create a new order with items & auto-provision invoice (FR10)
 */
router.post('/', (req, res, next) => {
  try {
    const db = getDb();
    const userId = req.user.id;
    const {
      customer_name,
      customer_phone,
      customer_email,
      shipping_address,
      payment_method,
      deposit_amount,
      notes,
      items
    } = req.body || {};

    // 1. Validation
    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        success: false,
        error: 'Danh sách sản phẩm trong đơn hàng không được để trống',
        code: 'EMPTY_ORDER_ITEMS'
      });
    }

    if (!customer_name || !customer_phone || !shipping_address) {
      return res.status(400).json({
        success: false,
        error: 'Tên khách hàng, số điện thoại và địa chỉ nhận hàng là bắt buộc',
        code: 'MISSING_CUSTOMER_INFO'
      });
    }

    const validPaymentMethods = [
      'bank_transfer',
      'installment',
      'full_cash',
      'card',
      'vnpay',
      'momo',
      'deposit_online'
    ];
    const resolvedPaymentMethod = validPaymentMethods.includes(payment_method)
      ? payment_method
      : 'bank_transfer';

    // 2. Validate and enrich order items
    let calculatedTotal = 0;
    const validatedItems = [];
    const requestedCarQty = new Map();

    for (const rawItem of items) {
      if (!rawItem || typeof rawItem !== 'object') {
        return res.status(400).json({
          success: false,
          error: 'Dữ liệu sản phẩm trong đơn hàng không hợp lệ',
          code: 'INVALID_ORDER_ITEM'
        });
      }

      const itemType = (rawItem.accessory_id || rawItem.item_type === 'accessory') ? 'accessory' : 'car';
      const rawItemId = rawItem.item_id ?? rawItem.car_id ?? rawItem.accessory_id ?? rawItem.id;
      const itemId = typeof rawItemId === 'number'
        ? rawItemId
        : (/^\d+$/.test(String(rawItemId ?? '').trim()) ? Number(String(rawItemId).trim()) : NaN);
      const rawQty = rawItem.quantity === undefined ? 1 : Number(rawItem.quantity);

      if (!itemId || !Number.isSafeInteger(itemId) || itemId <= 0) {
        return res.status(400).json({
          success: false,
          error: 'Mã sản phẩm (item_id/car_id) không hợp lệ',
          code: 'INVALID_ITEM_ID'
        });
      }

      if (!Number.isInteger(rawQty) || rawQty < 1 || rawQty > 100) {
        return res.status(400).json({
          success: false,
          error: 'Số lượng sản phẩm phải là số nguyên từ 1 đến 100',
          code: 'INVALID_QUANTITY'
        });
      }
      const quantity = rawQty;

      let itemName;
      let unitPrice;
      let color = (typeof rawItem.color === 'string' && rawItem.color.trim()) ? rawItem.color.trim() : 'Tiêu chuẩn';

      if (itemType === 'car') {
        const car = db.prepare('SELECT id, name, price, color, status, stock_quantity FROM cars WHERE id = ?').get(itemId);
        if (!car) {
          return res.status(404).json({
            success: false,
            error: `Không tìm thấy xe ô tô ID: ${itemId}`,
            code: 'CAR_NOT_FOUND'
          });
        }
        if (car.status === 'discontinued') {
          return res.status(400).json({
            success: false,
            error: `Mẫu xe ${car.name} đã ngừng kinh doanh`,
            code: 'CAR_DISCONTINUED'
          });
        }
        const totalRequestedQty = (requestedCarQty.get(itemId) || 0) + quantity;
        if (
          car.status === 'out_of_stock' ||
          (car.stock_quantity !== null && car.stock_quantity !== undefined && car.stock_quantity < totalRequestedQty)
        ) {
          return res.status(400).json({
            success: false,
            error: 'Xe này hiện không đủ số lượng trong kho',
            code: 'INSUFFICIENT_STOCK'
          });
        }
        requestedCarQty.set(itemId, totalRequestedQty);
        itemName = car.name;
        unitPrice = Number(car.price);
        color = (typeof rawItem.color === 'string' && rawItem.color.trim()) ? rawItem.color.trim() : (car.color || 'Tiêu chuẩn');
      } else {
        const acc = db.prepare('SELECT id, name, price FROM accessories WHERE id = ?').get(itemId);
        if (!acc) {
          return res.status(404).json({
            success: false,
            error: `Không tìm thấy phụ kiện ID: ${itemId}`,
            code: 'ACCESSORY_NOT_FOUND'
          });
        }
        itemName = acc.name;
        unitPrice = Number(acc.price);
      }

      if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
        return res.status(400).json({
          success: false,
          error: 'Đơn giá sản phẩm trong cơ sở dữ liệu không hợp lệ',
          code: 'INVALID_DB_PRICE'
        });
      }

      const subtotal = unitPrice * quantity;
      calculatedTotal += subtotal;

      validatedItems.push({
        item_type: itemType,
        item_id: itemId,
        item_name: itemName,
        unit_price: unitPrice,
        quantity,
        color,
        subtotal
      });
    }

    // Authoritative server-computed total (ignore client req.body.total_amount)
    const finalTotal = calculatedTotal;
    if (!Number.isFinite(finalTotal) || finalTotal <= 0) {
      return res.status(400).json({
        success: false,
        error: 'Tổng giá trị đơn hàng không hợp lệ',
        code: 'INVALID_TOTAL_AMOUNT'
      });
    }

    let finalDeposit = 0;
    if (deposit_amount !== undefined && deposit_amount !== null && deposit_amount !== '') {
      const parsedDeposit = Number(deposit_amount);
      if (!Number.isFinite(parsedDeposit) || parsedDeposit < 0 || parsedDeposit > finalTotal) {
        return res.status(400).json({
          success: false,
          error: 'Số tiền đặt cọc không hợp lệ (phải từ 0 đến tổng giá trị đơn hàng)',
          code: 'INVALID_DEPOSIT_AMOUNT'
        });
      }
      finalDeposit = parsedDeposit;
    } else if (resolvedPaymentMethod === 'deposit_online') {
      finalDeposit = Math.round(finalTotal * 0.1);
    }

    const paymentStatus = (resolvedPaymentMethod === 'full_cash' || resolvedPaymentMethod === 'card')
      ? 'paid'
      : (finalDeposit > 0 ? 'partially_paid' : 'unpaid');

    const email = customer_email || req.user.email || 'customer@fastcar.vn';
    const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = crypto.randomBytes(3).toString('hex').toUpperCase();
    const orderCode = `ORD-${datePrefix}-${randomSuffix}`;

    // 3. Insert order & order_items inside transaction
    const orderResult = transaction(db, () => {
      const insertOrder = db.prepare(`
        INSERT INTO orders (
          order_code, user_id, total_amount, deposit_amount, payment_method,
          payment_status, status, shipping_address, customer_name, customer_phone,
          customer_email, notes, created_at, updated_at
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, 'pending', ?, ?, ?,
          ?, ?, datetime('now'), datetime('now')
        );
      `);

      const resInsert = insertOrder.run(
        orderCode,
        userId,
        finalTotal,
        finalDeposit,
        resolvedPaymentMethod,
        paymentStatus,
        shipping_address,
        customer_name,
        customer_phone,
        email,
        notes || null
      );

      const orderId = resInsert.lastInsertRowid;

      const insertItem = db.prepare(`
        INSERT INTO order_items (
          order_id, item_type, item_id, item_name, unit_price, quantity, color, subtotal
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
      `);

      for (const it of validatedItems) {
        insertItem.run(
          orderId,
          it.item_type,
          it.item_id,
          it.item_name,
          it.unit_price,
          it.quantity,
          it.color,
          it.subtotal
        );
      }

      return orderId;
    });

    const newOrderId = orderResult;

    // 4. Auto-provision e-invoice record with Circular 78 XML
    let invoiceInfo = null;
    try {
      const invoiceData = createInvoiceForOrder(db, newOrderId);
      invoiceInfo = invoiceData.invoice;
    } catch (invErr) {
      console.error('[Order Service] Invoice auto-provision warning:', invErr.message);
    }

    const createdOrder = db.prepare('SELECT * FROM orders WHERE id = ?').get(newOrderId);
    const createdItems = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(newOrderId);

    res.status(201).json({
      success: true,
      message: 'Tạo đơn hàng thành công',
      order_code: orderCode,
      id: newOrderId,
      order_id: newOrderId,
      total_amount: finalTotal,
      deposit_amount: finalDeposit,
      order: {
        ...createdOrder,
        items: createdItems,
        invoice_number: invoiceInfo ? invoiceInfo.invoice_number : null,
        invoice_lookup_code: invoiceInfo ? invoiceInfo.lookup_code : null
      }
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 2. GET /api/orders - List orders (Customers see own orders; Admin/staff sees all)
 */
router.get('/', (req, res, next) => {
  try {
    const db = getDb();
    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    const { status } = req.query;

    let sql = 'SELECT * FROM orders';
    const params = [];
    const conditions = [];

    if (!isStaffOrAdmin) {
      conditions.push('user_id = ?');
      params.push(req.user.id);
    }

    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }

    if (conditions.length > 0) {
      sql += ' WHERE ' + conditions.join(' AND ');
    }

    sql += ' ORDER BY created_at DESC, id DESC;';

    const orders = db.prepare(sql).all(...params);

    // Attach summary of items for each order
    const enrichedOrders = orders.map(ord => {
      const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(ord.id);
      const invoice = db.prepare('SELECT id, invoice_number, lookup_code FROM invoices WHERE order_id = ?').get(ord.id);
      return {
        ...ord,
        items,
        invoice: invoice || null,
        item_count: items.reduce((acc, it) => acc + (it.quantity || 1), 0),
        items_summary: items.map(it => `${it.item_name} (x${it.quantity})`).join(', ')
      };
    });

    res.json({
      success: true,
      count: enrichedOrders.length,
      orders: enrichedOrders,
      data: enrichedOrders
    });
  } catch (err) {
    next(err);
  }
});

/**
 * 3. GET /api/orders/:id - Get order details with items and invoice summary
 */
router.get('/:id', (req, res, next) => {
  try {
    const db = getDb();
    const rawId = String(req.params.id || '').trim();
    if (!/^\d+$/.test(rawId)) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy đơn hàng yêu cầu',
        code: 'ORDER_NOT_FOUND'
      });
    }
    const orderId = parseInt(rawId, 10);

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
    if (!order) {
      return res.status(404).json({
        success: false,
        error: 'Không tìm thấy đơn hàng yêu cầu',
        code: 'ORDER_NOT_FOUND'
      });
    }

    // Cross-user authorization check
    const isStaffOrAdmin = ['admin', 'staff'].includes(req.user.role);
    if (!isStaffOrAdmin && order.user_id !== req.user.id) {
      return res.status(403).json({
        success: false,
        error: 'Bạn không có quyền truy cập vào đơn hàng này',
        code: 'ACCESS_DENIED'
      });
    }

    const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
    const invoice = db.prepare('SELECT * FROM invoices WHERE order_id = ?').get(orderId);

    res.json({
      success: true,
      order: {
        ...order,
        items,
        invoice: invoice || null
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
