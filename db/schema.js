
import { pgTable, serial, text, timestamp, jsonb, integer, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const quotations = pgTable('quotations', {
  id: serial('id').primaryKey(),
  publicId: uuid('public_id').default(sql`gen_random_uuid()`).notNull(),
  quotationNo: text('quotation_no').notNull(),
  date: timestamp('date').defaultNow().notNull(),
  clientName: text('client_name'),
  totalAmount: integer('total_amount'),
  status: text('status').default('pending'), // pass, failed, pending
  data: jsonb('data').notNull(), // Stores the full JSON structure of the quotation
  deletedAt: timestamp('deleted_at'), // soft-delete: non-null = in Bin, excluded from lists/dashboard; null = active
  createdAt: timestamp('created_at').defaultNow(),
});

export const proformas = pgTable('proformas', {
  id: serial('id').primaryKey(),
  publicId: uuid('public_id').default(sql`gen_random_uuid()`).notNull(),
  quotationNo: text('quotation_no').notNull(), // Can keep same column name or change to proforma_no, keeping same for simplicity/compatibility
  date: timestamp('date').defaultNow().notNull(),
  clientName: text('client_name'),
  totalAmount: integer('total_amount'),
  status: text('status').default('pending'),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const punches = pgTable('punches', {
  id: serial('id').primaryKey(),
  employeeId: text('employee_id').notNull(),
  clientName: text('client_name'),
  areaName: text('area_name'),
  type: text('type').notNull(), // 'in' or 'out'
  timestamp: timestamp('timestamp').defaultNow().notNull(),
  lat: text('lat'), // text to be safe with precision, or real/double precision if supported by driver easily
  lng: text('lng'),
  workDetails: text('work_details'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const works = pgTable('works', {
  id: serial('id').primaryKey(),
  clientName: text('client_name').notNull(),
  clientPhone: text('client_phone'),
  clientAddress: text('client_address'),
  instructions: text('instructions'),
  userId: text('user_id'), // Clerk User ID - DEPRECATED
  userIds: jsonb('user_ids'), // Array of Clerk User IDs (office staff with a web login)
  employeeIds: jsonb('employee_ids').default([]), // Array of employees.id — field staff who use the mobile app (no Clerk login)
  completionPhotoUrl: text('completion_photo_url'), // optional proof-of-work photo captured at client punch-out (Vercel Blob URL)
  status: text('status').default('pending'), // pending, completed
  createdAt: timestamp('created_at').defaultNow(),
});

export const salarySlips = pgTable('salary_slips', {
  id: serial('id').primaryKey(),
  employeeName: text('employee_name').notNull(),
  employeeId: text('employee_id'),
  designation: text('designation'),
  monthYear: text('month_year').notNull(), // e.g. "March 2024"
  
  // Employee documents
  aadhaarNo: text('aadhaar_no'),
  panNo: text('pan_no'),
  uanNo: text('uan_no'),
  utrNo: text('utr_no'), // Payment reference
  
  // JSONB for flexible earnings/deductions structure
  earnings: jsonb('earnings'), 
  deductions: jsonb('deductions'),
  
  // Specific requested fields
  advanceSalary: integer('advance_salary').default(0),
  basicSalary: integer('basic_salary'),
  
  // Totals
  totalEarnings: integer('total_earnings'),
  totalDeductions: integer('total_deductions'),
  netPayable: integer('net_payable'),
  
  // Attendance
  workDays: integer('work_days'),
  holidays: integer('holidays'),
  paidDays: integer('paid_days'), 
  
  createdAt: timestamp('created_at').defaultNow(),
});

export const employees = pgTable('employees', {
  id: serial('id').primaryKey(),
  employeeCode: text('employee_code').unique(), // New custom ID: CSS + 8 digits
  name: text('name').notNull(),
  designation: text('designation'),
  mobile: text('mobile'),
  email: text('email'),
  address: text('address'),
  panNo: text('pan_no'),
  aadhaarNo: text('aadhaar_no'),
  uanNo: text('uan_no'),
  bankAccountNo: text('bank_account_no'),
  ifscCode: text('ifsc_code'),
  joinDate: timestamp('join_date'),
  basicSalary: integer('basic_salary'),
  advanceBalance: integer('advance_balance').default(0),
  status: text('status').default('active'), // active, inactive
  pairingCode: text('pairing_code'), // short-lived code shown to admin to hand to employee for mobile app setup
  pairingCodeExpiresAt: timestamp('pairing_code_expires_at'),
  deviceToken: text('device_token').unique(), // long-lived token the mobile app uses to authenticate as this employee
  deviceTokenCreatedAt: timestamp('device_token_created_at'),
  receiptsAccess: text('receipts_access').default('false'), // 'true'/'false' -- whether this field employee can create/edit receipts from the mobile app (admin-granted, per employee, via Settings)
  createdAt: timestamp('created_at').defaultNow(),
});

export const estimates = pgTable('estimates', {
  id: serial('id').primaryKey(),
  publicId: uuid('public_id').default(sql`gen_random_uuid()`).notNull(),
  billNo: text('bill_no').notNull(),
  billDate: timestamp('bill_date').defaultNow().notNull(),
  clientName: text('client_name'),
  totalAmount: integer('total_amount'),
  paidAmount: integer('paid_amount').default(0),
  payments: jsonb('payments').default([]), // array of { amount, date, method, note }
  status: text('status').default('pending'),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const receipts = pgTable('receipts', {
  id: serial('id').primaryKey(),
  receiptNo: text('receipt_no').notNull(),
  clientName: text('client_name'),
  clientAddress: text('client_address'),
  invoiceNo: text('invoice_no'),       // reference to a quotation/estimate/invoice no
  billingRef: text('billing_ref'),     // auto-generated internal reference
  description: text('description'),
  amount: integer('amount').notNull(),
  date: text('date').notNull(),
  method: text('method').default('Cash'),
  note: text('note'),
  employeeId: integer('employee_id'), // references employees.id when raised from the mobile app; null for dashboard-created receipts
  source: text('source').default('admin'), // 'admin' (dashboard) | 'employee' (mobile app)
  createdAt: timestamp('created_at').defaultNow(),
});

export const expenses = pgTable('expenses', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id'), // references employees.id; nullable so a deleted employee doesn't orphan the record
  employeeName: text('employee_name').notNull(), // snapshot at time of entry, survives employee edits/deletion
  type: text('type').notNull().default('given'), // 'given' (office payment: rent, salary, salary advance... no effect on staff balance) | staff credit/debit, see app/lib/ledger.js: 'float' | 'collected' | 'spent' | 'returned'
  category: text('category').notNull().default('Conveyance'), // Conveyance, Fuel, Food, Salary, Advance, Tools, Other -- used for 'given' and 'spent', '' for the rest
  clientName: text('client_name'), // only used when type='collected'
  amount: integer('amount').notNull(),
  date: text('date').notNull(), // YYYY-MM-DD
  purpose: text('purpose'), // free-text reason/note
  status: text('status').default('pending'), // pending | settled (meaning depends on type: deducted-from-salary for 'given', checked by the office for 'spent'; the rest are always settled)
  receiptPhotoUrl: text('receipt_photo_url'), // optional proof photo (Vercel Blob); auto-deleted ~10 days after creation by the cron cleanup
  source: text('source').default('admin'), // 'admin' (entered on dashboard) | 'employee' (logged from the mobile app)
  createdAt: timestamp('created_at').defaultNow(),
});

export const attendanceRemarks = pgTable('attendance_remarks', {
  id: serial('id').primaryKey(),
  employeeId: text('employee_id').notNull(),
  date: text('date').notNull(), // text to match locale date string used in grouping
  remark: text('remark').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});


export const locationPings = pgTable('location_pings', {
  id: serial('id').primaryKey(),
  employeeId: integer('employee_id').notNull(), // references employees.id
  lat: text('lat').notNull(),
  lng: text('lng').notNull(),
  accuracy: text('accuracy'),
  battery: text('battery'),
  recordedAt: timestamp('recorded_at').notNull(), // device clock, when the GPS fix was taken
  createdAt: timestamp('created_at').defaultNow(),
});

// Records each FAILED device-pairing attempt (wrong/expired code) keyed by IP,
// so we can lock an IP out after too many failures — a brute-force guard on the
// 6-digit pairing code. Successful pairings clear an IP's rows.
export const pairingAttempts = pgTable('pairing_attempts', {
  id: serial('id').primaryKey(),
  ip: text('ip').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// OEM / vendor contact directory — records that don't fit anywhere else in the
// app (an OEM sales rep, their colleagues, vertical heads). Each entry can hold
// multiple people so we can reach a backup when the primary contact is out.
export const contacts = pgTable('contacts', {
  id: serial('id').primaryKey(),
  companyName: text('company_name').notNull(),
  officeAddress: text('office_address'),
  rmaAddress: text('rma_address'),
  products: text('products'), // free-text description of what they sell
  people: jsonb('people').default([]), // [{ name, designation, mobile, email }]
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const worksheets = pgTable('worksheets', {
  id: serial('id').primaryKey(),
  date: text('date'), // Storing as text for simplicity with date inputs
  work: text('work'),
  person: text('person'),
  client: text('client'),
  startTime: text('start_time'),
  endTime: text('end_time'),
  location: text('location'),
  products: text('products'),
  report: text('report'),
  status: text('status'),
  payment: text('payment'),
  remark: text('remark'),
  createdAt: timestamp('created_at').defaultNow(),
});
