# Project C - Inventory & Cost Management System

## Overview

This project is an internal inventory and cost management system for a chili sauce manufacturing business.

The objective is to build a practical business application that reflects the real-world workflow of the business, not a generic ERP.

The application will be used to:

- Manage raw material purchases
- Manage monthly inventory stocktakes
- Manage monthly finished goods stocktakes
- Calculate inventory consumption
- Support FIFO costing in a later phase

---

## Source of Truth

### Database

The database structure is defined in:

```text
ddl.sql
```

Treat `ddl.sql` as the single source of truth.

Do not rename tables, columns, relationships, or constraints unless explicitly requested by the user.

If there is any conflict between code and documentation, follow `ddl.sql`.

### UI Reference

Visual identity is provided in:

```text
UI/
└── Logo Tương Ớt Cần Thành.png
```

Use the logo as the primary branding reference.

Preferred style:

- Vietnamese business application
- Clean and practical
- Inventory-focused dashboard
- Warm colors inspired by chili sauce products
- Minimalistic and data-oriented
- Mobile-friendly

Avoid:

- Corporate ERP styling
- Excessive animations
- Fancy visual effects

---

## Business Model

The business manages inventory using periodic stocktaking.

The business does NOT currently record:

- Material issue transactions
- Production batches
- Manufacturing execution logs
- Work orders

Do not introduce these concepts unless explicitly requested.

---

## Inventory Categories

### Materials

Raw materials purchased from suppliers.

Examples:

- Ớt
- Muối
- Vỏ can 5L
- Vỏ chai 500ml
- Vỏ chai 1.5L
- Sodium Benzoate
- Tem lớn
- Tem nhỏ

Materials are used in purchase records.

### Inventory Items

Inventory items are counted during monthly stocktakes.

These represent intermediate inventory or inventory storage units.

Examples:

- Phi trắng dồn
- Phi trắng chưa dồn
- Phi tròn dồn
- Phi tròn chưa dồn
- Phi xanh đỏ dồn
- Phi xanh đỏ chưa dồn
- Vỏ can 5L
- Vỏ chai 500ml
- Vỏ chai 1.5L
- Sodium Benzoate

Important:

Inventory Items are NOT the same as Materials.

Do not merge these concepts.

### Products

Finished goods ready for sale.

Examples:

- Can 5L
- Chai 500ml
- Can 1.5L

Conversion ratios:

```text
Can 5L     = 1
Chai 500ml = 0.1
Can 1.5L   = 0.3
```

---

## Chili Inventory Rules

The inventory item named:

```text
Ớt
```

has been intentionally removed.

Reason:

Total chili inventory must be derived from drum counts.

Formula:

```text
Total Chili (kg)
=
Phi trắng dồn × 130
+ Phi trắng chưa dồn × 100
+ Phi tròn dồn × 105
+ Phi tròn chưa dồn × 80
+ Phi xanh đỏ dồn × 120
+ Phi xanh đỏ chưa dồn × 100
```

Do not store a separate inventory item for total chili quantity.

Always derive it.

---

## Initial Data

The snapshot date:

```text
2026-02-17
```

represents beginning inventory.

Treat it as the opening balance.

It is not a regular month-end stocktake.

---

## Phase 1 Scope

Current scope:

- Authentication
- Dashboard
- Materials management
- Suppliers management
- Inventory purchases
- Inventory stocktakes
- Finished goods stocktakes
- CSV import
- Reporting

The application should be fully usable without FIFO.

---

## Phase 2 Scope

Future work:

- FIFO costing
- Consumption calculations
- Cost of Goods Sold (COGS)
- Historical inventory valuation
- Inventory analytics

Do not implement Phase 2 unless requested.

---

## FIFO Design Notes

FIFO will be implemented using periodic inventory accounting.

Consumption formula:

```text
Consumed
=
Beginning Inventory
+
Purchases
-
Ending Inventory
```

FIFO calculations will primarily use:

- inventory_in
- inventory_in_detail
- inventory_snapshot
- inventory_snapshot_detail

No FIFO tables currently exist.

Do not create FIFO tables until Phase 2.

---

## Development Principles

### Keep It Simple

Prefer simple solutions.

Avoid ERP-style complexity.

### Respect Existing Workflow

The software should adapt to the business.

The business should not be forced to adapt to software.

### Database First

Always review:

```text
ddl.sql
```

before generating:

- SQL queries
- repositories
- APIs
- forms
- reports

### Avoid Premature Features

Do not add:

- audit logs
- approval workflows
- warehouse transfers
- multi-warehouse support
- production batch tracking

unless explicitly requested.

---

## Recommended Build Order

1. Supabase connection
2. Authentication
3. Dashboard shell
4. Materials module
5. Suppliers module
6. Inventory purchase module
7. Inventory stocktake module
8. Finished goods module
9. Reporting
10. FIFO (future)

---

## Expected Mindset

Build a lightweight inventory system for a real manufacturing business.

Do not build an ERP.

---

## Important Rule

Before making any database change:

1. Read ddl.sql.
2. Explain the proposed change.
3. Wait for user approval.

Never modify the database schema automatically.