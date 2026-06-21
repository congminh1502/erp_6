const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Papa = require('papaparse');
require('dotenv').config();

const { supabase, getNextId } = require('./lib/supabase');
const requireAuth = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// Setup Multer for CSV uploads (destined for temporary uploads inside workspace)
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir);
}
const upload = multer({ dest: 'uploads/' });

// Security and Boilerplate
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://unpkg.com", "https://cdn.jsdelivr.net"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"]
    }
  }
}));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Configure Session Middleware
app.use(session({
  secret: process.env.SESSION_SECRET || 'chili-sauce-erp-session-secret-key-12345',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 24 hours
}));

// Setup template engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Flash messaging middleware
app.use((req, res, next) => {
  res.locals.success_msg = req.session.success_msg || '';
  res.locals.error_msg = req.session.error_msg || '';
  delete req.session.success_msg;
  delete req.session.error_msg;
  next();
});

// --- HELPER FUNCTIONS ---

// Chili Drum Factor list
const drumFactors = {
  "Phi trắng dồn": 130,
  "Phi trắng chưa dồn": 100,
  "Phi tròn dồn": 105,
  "Phi tròn chưa dồn": 80,
  "Phi xanh đỏ dồn": 120,
  "Phi xanh đỏ chưa dồn": 100
};

/**
 * Calculates total chili quantity based on drum counts.
 */
function calculateChiliTotal(details) {
  let total = 0;
  if (!details) return 0;
  details.forEach(d => {
    const itemName = d.inventory_items ? d.inventory_items.name.trim() : '';
    if (drumFactors[itemName] !== undefined) {
      total += (d.quantity || 0) * drumFactors[itemName];
    }
  });
  return total;
}

/**
 * Calculates total finished goods converted volume in 5L equivalent.
 */
function calculateFgVolume(details) {
  let total = 0;
  if (!details) return 0;
  details.forEach(d => {
    const factor = d.products ? d.products.conversion_to_5l : 1.0;
    total += (d.quantity || 0) * factor;
  });
  return total;
}

// --- AUTHENTICATION ROUTES ---

app.get('/login', (req, res) => {
  if (req.session && req.session.isAuthenticated) {
    return res.redirect('/dashboard');
  }
  res.render('login', { title: 'Sign In' });
});

app.post('/login', (req, res) => {
  const { username, password } = req.body;
  const adminUser = process.env.ADMIN_USERNAME || 'admin';
  const adminPass = process.env.ADMIN_PASSWORD || 'admin';
  
  if (username === adminUser && password === adminPass) {
    req.session.isAuthenticated = true;
    req.session.success_msg = 'Successfully signed in!';
    return res.redirect('/dashboard');
  }
  
  res.render('login', { 
    title: 'Sign In', 
    error_msg: 'Invalid username or password. Please try again.' 
  });
});

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.redirect('/login');
  });
});

// All routes below are protected
app.use(requireAuth);

app.get('/', (req, res) => {
  res.redirect('/dashboard');
});

// --- DASHBOARD ROUTE ---
app.get('/dashboard', async (req, res) => {
  try {
    // 1. Materials Count
    const { count: materialsCount, error: matErr } = await supabase
      .from('materials')
      .select('*', { count: 'exact', head: true });

    // 2. Suppliers Count
    const { count: suppliersCount, error: supErr } = await supabase
      .from('suppliers')
      .select('*', { count: 'exact', head: true });

    // 3. Monthly Purchases Sum
    // We get all purchases and sum the cost locally to avoid complex date filtering in Supabase
    const { data: purchaseData, error: purErr } = await supabase
      .from('inventory_in')
      .select(`
        id,
        inventory_date,
        details: inventory_in_detail ( total_cost )
      `);
      
    let monthlyPurchases = 0;
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth(); // 0-indexed
    
    if (purchaseData) {
      purchaseData.forEach(p => {
        const pDate = new Date(p.inventory_date);
        if (pDate.getFullYear() === currentYear && pDate.getMonth() === currentMonth) {
          if (p.details) {
            p.details.forEach(d => {
              monthlyPurchases += Number(d.total_cost || 0);
            });
          }
        }
      });
    }

    // 4. Latest Stocktake & Derived Chili stock
    const { data: snapshotData, error: snapErr } = await supabase
      .from('inventory_snapshot')
      .select(`
        id,
        snapshot_date,
        details: inventory_snapshot_detail (
          quantity,
          inventory_items ( name, unit )
        )
      `)
      .order('snapshot_date', { ascending: false })
      .limit(1);

    let totalChili = 0;
    let latestStocktakeDate = null;
    const drumCounts = [
      { name: "Phi trắng dồn", qty: 0, factor: 130 },
      { name: "Phi trắng chưa dồn", qty: 0, factor: 100 },
      { name: "Phi tròn dồn", qty: 0, factor: 105 },
      { name: "Phi tròn chưa dồn", qty: 0, factor: 80 },
      { name: "Phi xanh đỏ dồn", qty: 0, factor: 120 },
      { name: "Phi xanh đỏ chưa dồn", qty: 0, factor: 100 }
    ];

    if (snapshotData && snapshotData.length > 0) {
      const latestSnapshot = snapshotData[0];
      latestStocktakeDate = latestSnapshot.snapshot_date;
      totalChili = calculateChiliTotal(latestSnapshot.details);
      
      if (latestSnapshot.details) {
        latestSnapshot.details.forEach(d => {
          const itemName = d.inventory_items ? d.inventory_items.name.trim() : '';
          const drum = drumCounts.find(item => item.name === itemName);
          if (drum) {
            drum.qty = d.quantity || 0;
          }
        });
      }
    }

    // 5. Finished Goods volume
    const { data: fgData, error: fgErr } = await supabase
      .from('finished_goods_snapshot')
      .select(`
        id,
        snapshot_date,
        details: finished_goods_snapshot_detail (
          quantity,
          products ( name, conversion_to_5l )
        )
      `)
      .order('snapshot_date', { ascending: false })
      .limit(1);

    let fgVolume = 0;
    if (fgData && fgData.length > 0) {
      fgVolume = calculateFgVolume(fgData[0].details);
    }

    // 6. Recent purchases list
    const { data: recentPurchases, error: recPurErr } = await supabase
      .from('inventory_in')
      .select(`
        id,
        inventory_date,
        suppliers ( name ),
        details: inventory_in_detail ( total_cost )
      `)
      .order('inventory_date', { ascending: false })
      .limit(5);

    if (recentPurchases) {
      recentPurchases.forEach(p => {
        let totalCost = 0;
        if (p.details) {
          p.details.forEach(d => totalCost += Number(d.total_cost || 0));
        }
        p.total_cost = totalCost;
      });
    }

    res.render('dashboard', {
      title: 'Dashboard',
      activePage: 'dashboard',
      materialsCount: materialsCount || 0,
      suppliersCount: suppliersCount || 0,
      monthlyPurchases,
      totalChili,
      latestStocktakeDate,
      drumCounts,
      fgVolume,
      latestPurchases: recentPurchases || []
    });

  } catch (err) {
    console.error('Dashboard logic error:', err);
    req.session.error_msg = 'Database lookup error. Please verify your Supabase settings.';
    res.render('dashboard', {
      title: 'Dashboard',
      activePage: 'dashboard',
      materialsCount: 0,
      suppliersCount: 0,
      monthlyPurchases: 0,
      totalChili: 0,
      latestStocktakeDate: null,
      drumCounts: [],
      fgVolume: 0,
      latestPurchases: []
    });
  }
});

// --- MATERIALS ROUTES ---

app.get('/materials', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('materials')
      .select('*')
      .order('name');
    
    res.render('materials', {
      title: 'Materials Management',
      activePage: 'materials',
      materials: data || []
    });
  } catch (err) {
    console.error(err);
    res.render('materials', {
      title: 'Materials Management',
      activePage: 'materials',
      materials: [],
      error_msg: 'Failed to retrieve materials.'
    });
  }
});

app.post('/materials/add', async (req, res) => {
  try {
    const { name, unit } = req.body;
    const id = await getNextId('materials');
    
    const { error } = await supabase
      .from('materials')
      .insert({ id, name, unit });
      
    if (error) throw error;
    req.session.success_msg = `Material "${name}" created successfully.`;
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to create material.';
  }
  res.redirect('/materials');
});

app.post('/materials/edit/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, unit } = req.body;
    
    const { error } = await supabase
      .from('materials')
      .update({ name, unit })
      .eq('id', id);
      
    if (error) throw error;
    req.session.success_msg = `Material updated successfully.`;
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to update material.';
  }
  res.redirect('/materials');
});

app.post('/materials/delete/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase
      .from('materials')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
    req.session.success_msg = 'Material deleted successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to delete material. Ensure it is not linked to any purchases.';
  }
  res.redirect('/materials');
});

// --- SUPPLIERS ROUTES ---

app.get('/suppliers', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('suppliers')
      .select('*')
      .order('name');
      
    res.render('suppliers', {
      title: 'Suppliers Management',
      activePage: 'suppliers',
      suppliers: data || []
    });
  } catch (err) {
    console.error(err);
    res.render('suppliers', {
      title: 'Suppliers Management',
      activePage: 'suppliers',
      suppliers: [],
      error_msg: 'Failed to retrieve suppliers.'
    });
  }
});

app.post('/suppliers/add', async (req, res) => {
  try {
    const { name } = req.body;
    const id = await getNextId('suppliers');
    
    const { error } = await supabase
      .from('suppliers')
      .insert({ id, name });
      
    if (error) throw error;
    req.session.success_msg = `Supplier "${name}" registered successfully.`;
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to create supplier.';
  }
  res.redirect('/suppliers');
});

app.post('/suppliers/edit/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name } = req.body;
    
    const { error } = await supabase
      .from('suppliers')
      .update({ name })
      .eq('id', id);
      
    if (error) throw error;
    req.session.success_msg = 'Supplier updated successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to update supplier.';
  }
  res.redirect('/suppliers');
});

app.post('/suppliers/delete/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase
      .from('suppliers')
      .delete()
      .eq('id', id);
      
    if (error) throw error;
    req.session.success_msg = 'Supplier deleted successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to delete supplier. Ensure it is not linked to any purchases.';
  }
  res.redirect('/suppliers');
});

// --- PURCHASES ROUTES ---

app.get('/purchases', async (req, res) => {
  try {
    // 1. Fetch materials and suppliers for form select
    const materials = await supabase.from('materials').select('*').order('name');
    const suppliers = await supabase.from('suppliers').select('*').order('name');
    
    // 2. Fetch all purchases joined with supplier and details
    const { data: purchases, error } = await supabase
      .from('inventory_in')
      .select(`
        id,
        inventory_date,
        supplier_id,
        suppliers ( id, name ),
        details: inventory_in_detail (
          id,
          quantity,
          unit_cost,
          total_cost,
          materials ( id, name, unit )
        )
      `)
      .order('inventory_date', { ascending: false });
      
    if (error) throw error;
    
    // Calculate total cost for each purchase record
    if (purchases) {
      purchases.forEach(p => {
        let totalCost = 0;
        if (p.details) {
          p.details.forEach(d => totalCost += Number(d.total_cost || 0));
        }
        p.total_cost = totalCost;
      });
    }

    res.render('purchases', {
      title: 'Inventory Purchases',
      activePage: 'purchases',
      purchases: purchases || [],
      materials: materials.data || [],
      suppliers: suppliers.data || []
    });
  } catch (err) {
    console.error(err);
    res.render('purchases', {
      title: 'Inventory Purchases',
      activePage: 'purchases',
      purchases: [],
      materials: [],
      suppliers: [],
      error_msg: 'Failed to retrieve purchases.'
    });
  }
});

app.post('/purchases/add', async (req, res) => {
  try {
    const { inventory_date, supplier_id } = req.body;
    
    // 1. Insert into inventory_in parent table
    const purchaseId = await getNextId('inventory_in');
    const { error: parentErr } = await supabase
      .from('inventory_in')
      .insert({ id: purchaseId, inventory_date, supplier_id });
      
    if (parentErr) throw parentErr;
    
    // 2. Scan body to insert non-zero material quantities
    const keys = Object.keys(req.body);
    for (const key of keys) {
      if (key.startsWith('qty_')) {
        const materialId = key.split('_')[1];
        const quantity = parseFloat(req.body[key]) || 0;
        const unitCost = parseFloat(req.body[`cost_${materialId}`]) || 0;
        
        if (quantity > 0) {
          const detailId = await getNextId('inventory_in_detail');
          const totalCost = quantity * unitCost;
          
          const { error: childErr } = await supabase
            .from('inventory_in_detail')
            .insert({
              id: detailId,
              inventory_in_id: purchaseId,
              material_id: Number(materialId),
              quantity,
              unit_cost: unitCost,
              total_cost: totalCost
            });
            
          if (childErr) console.error(`Error inserting detail for material ${materialId}:`, childErr);
        }
      }
    }
    
    req.session.success_msg = 'Purchase order recorded successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to record purchase receipt.';
  }
  res.redirect('/purchases');
});

app.post('/purchases/delete/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Delete child items first to satisfy foreign key constraint
    await supabase.from('inventory_in_detail').delete().eq('inventory_in_id', id);
    // Delete parent purchase record
    const { error } = await supabase.from('inventory_in').delete().eq('id', id);
    
    if (error) throw error;
    req.session.success_msg = 'Purchase receipt deleted successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to delete purchase receipt.';
  }
  res.redirect('/purchases');
});

// CSV Import Route for Purchases
app.post('/purchases/import', upload.single('csv_file'), async (req, res) => {
  if (!req.file) {
    req.session.error_msg = 'No CSV file uploaded.';
    return res.redirect('/purchases');
  }
  
  const filePath = req.file.path;
  try {
    const fileContent = fs.readFileSync(filePath, 'utf8');
    const parsed = Papa.parse(fileContent, { header: true, skipEmptyLines: true });
    
    if (parsed.errors && parsed.errors.length > 0) {
      console.warn('CSV parsing warnings:', parsed.errors);
    }
    
    const rows = parsed.data;
    if (rows.length === 0) {
      req.session.error_msg = 'Uploaded CSV is empty.';
      return res.redirect('/purchases');
    }
    
    // Pre-cache suppliers and materials maps to optimize lookups
    const suppliersRes = await supabase.from('suppliers').select('*');
    const suppliersMap = {};
    if (suppliersRes.data) {
      suppliersRes.data.forEach(s => suppliersMap[s.name.trim().toLowerCase()] = s.id);
    }
    
    const materialsRes = await supabase.from('materials').select('*');
    const materialsMap = {};
    if (materialsRes.data) {
      materialsRes.data.forEach(m => materialsMap[m.name.trim().toLowerCase()] = { id: m.id, unit: m.unit });
    }
    
    // We group records by date and supplier so we create unified purchase documents
    const groupedPurchases = {}; // Key: "date_supplierName" -> { date, supplierId, items: [] }
    
    for (const row of rows) {
      const dateStr = row.inventory_date || row.Date || '';
      const supplierName = row.supplier_name || row.Supplier || '';
      const materialName = row.material_name || row.Material || '';
      const quantity = parseFloat(row.quantity || row.Quantity) || 0;
      const unitCost = parseFloat(row.unit_cost || row.Cost || row.Price) || 0;
      
      if (!dateStr || !supplierName || !materialName || quantity <= 0) {
        continue;
      }
      
      // Resolve Supplier ID (Create if doesn't exist)
      let supplierId = suppliersMap[supplierName.trim().toLowerCase()];
      if (!supplierId) {
        supplierId = await getNextId('suppliers');
        await supabase.from('suppliers').insert({ id: supplierId, name: supplierName.trim() });
        suppliersMap[supplierName.trim().toLowerCase()] = supplierId;
      }
      
      // Resolve Material ID (Create if doesn't exist)
      let materialInfo = materialsMap[materialName.trim().toLowerCase()];
      let materialId;
      if (!materialInfo) {
        materialId = await getNextId('materials');
        const unit = row.unit || 'kg';
        await supabase.from('materials').insert({ id: materialId, name: materialName.trim(), unit });
        materialsMap[materialName.trim().toLowerCase()] = { id: materialId, unit };
      } else {
        materialId = materialInfo.id;
      }
      
      // Group items
      const groupKey = `${dateStr.trim()}_${supplierId}`;
      if (!groupedPurchases[groupKey]) {
        groupedPurchases[groupKey] = {
          date: dateStr.trim(),
          supplierId,
          items: []
        };
      }
      
      groupedPurchases[groupKey].items.push({
        materialId,
        quantity,
        unitCost
      });
    }
    
    // Save grouped purchases to database
    let importCount = 0;
    for (const key of Object.keys(groupedPurchases)) {
      const gp = groupedPurchases[key];
      const purchaseId = await getNextId('inventory_in');
      
      // Insert Parent Receipt
      const { error: pErr } = await supabase
        .from('inventory_in')
        .insert({ id: purchaseId, inventory_date: gp.date, supplier_id: gp.supplierId });
        
      if (pErr) {
        console.error('Error inserting CSV parent purchase:', pErr);
        continue;
      }
      
      // Insert Children Details
      for (const item of gp.items) {
        const detailId = await getNextId('inventory_in_detail');
        const totalCost = item.quantity * item.unitCost;
        
        await supabase.from('inventory_in_detail').insert({
          id: detailId,
          inventory_in_id: purchaseId,
          material_id: item.materialId,
          quantity: item.quantity,
          unit_cost: item.unitCost,
          total_cost: totalCost
        });
      }
      importCount++;
    }
    
    req.session.success_msg = `Successfully imported ${importCount} purchase receipts from CSV.`;
  } catch (err) {
    console.error('CSV import error:', err);
    req.session.error_msg = 'Error parsing and inserting CSV. Please verify file format.';
  } finally {
    // Delete temp upload file
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  res.redirect('/purchases');
});

// --- STOCKTAKES ROUTES ---

app.get('/stocktakes', async (req, res) => {
  try {
    // 1. Fetch inventory items for forms
    const items = await supabase.from('inventory_items').select('*').order('name');
    
    // 2. Fetch snapshots joined with detail and inventory_items
    const { data: snapshots, error } = await supabase
      .from('inventory_snapshot')
      .select(`
        id,
        snapshot_date,
        details: inventory_snapshot_detail (
          id,
          quantity,
          inventory_items ( id, name, unit )
        )
      `)
      .order('snapshot_date', { ascending: false });
      
    if (error) throw error;
    
    // Calculate total chili derived stock for each snapshot
    if (snapshots) {
      snapshots.forEach(st => {
        st.chili_total = calculateChiliTotal(st.details);
      });
    }

    res.render('stocktakes', {
      title: 'Inventory Stocktakes',
      activePage: 'stocktakes',
      stocktakes: snapshots || [],
      items: items.data || []
    });
  } catch (err) {
    console.error(err);
    res.render('stocktakes', {
      title: 'Inventory Stocktakes',
      activePage: 'stocktakes',
      stocktakes: [],
      items: [],
      error_msg: 'Failed to retrieve inventory stocktakes.'
    });
  }
});

app.post('/stocktakes/add', async (req, res) => {
  try {
    const { snapshot_date } = req.body;
    
    // 1. Insert into inventory_snapshot
    const snapshotId = await getNextId('inventory_snapshot');
    const { error: parentErr } = await supabase
      .from('inventory_snapshot')
      .insert({ id: snapshotId, snapshot_date });
      
    if (parentErr) throw parentErr;
    
    // 2. Scan body to insert items
    const keys = Object.keys(req.body);
    for (const key of keys) {
      if (key.startsWith('qty_')) {
        const itemId = key.split('_')[1];
        const quantity = parseFloat(req.body[key]);
        
        if (!isNaN(quantity) && quantity >= 0) {
          const detailId = await getNextId('inventory_snapshot_detail');
          const { error: childErr } = await supabase
            .from('inventory_snapshot_detail')
            .insert({
              id: detailId,
              snapshot_id: snapshotId,
              inventory_item_id: Number(itemId),
              quantity
            });
            
          if (childErr) console.error(`Error inserting stocktake detail for item ${itemId}:`, childErr);
        }
      }
    }
    
    req.session.success_msg = 'Monthly stocktake recorded successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to record stocktake.';
  }
  res.redirect('/stocktakes');
});

app.post('/stocktakes/delete/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    await supabase.from('inventory_snapshot_detail').delete().eq('snapshot_id', id);
    const { error } = await supabase.from('inventory_snapshot').delete().eq('id', id);
    
    if (error) throw error;
    req.session.success_msg = 'Stocktake record deleted successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to delete stocktake.';
  }
  res.redirect('/stocktakes');
});

// CSV Import Route for Stocktakes
app.post('/stocktakes/import', upload.single('csv_file'), async (req, res) => {
  if (!req.file) {
    req.session.error_msg = 'No CSV file uploaded.';
    return res.redirect('/stocktakes');
  }
  
  const filePath = req.file.path;
  try {
    const fileContent = fs.readFileSync(filePath, 'utf8');
    const parsed = Papa.parse(fileContent, { header: true, skipEmptyLines: true });
    
    const rows = parsed.data;
    if (rows.length === 0) {
      req.session.error_msg = 'Uploaded CSV is empty.';
      return res.redirect('/stocktakes');
    }
    
    // Cache inventory items
    const itemsRes = await supabase.from('inventory_items').select('*');
    const itemsMap = {};
    if (itemsRes.data) {
      itemsRes.data.forEach(item => itemsMap[item.name.trim().toLowerCase()] = item.id);
    }
    
    // Group items by date
    const groupedStocktakes = {}; // Key: "date" -> { date, items: [] }
    
    for (const row of rows) {
      const dateStr = row.snapshot_date || row.Date || '';
      const itemName = row.inventory_item_name || row.Item || '';
      const quantity = parseFloat(row.quantity || row.Quantity || 0);
      
      if (!dateStr || !itemName || isNaN(quantity)) continue;
      
      let itemId = itemsMap[itemName.trim().toLowerCase()];
      if (!itemId) {
        itemId = await getNextId('inventory_items');
        const unit = itemName.includes("Phi") ? "phi" : "cái";
        await supabase.from('inventory_items').insert({ 
          id: itemId, 
          name: itemName.trim(), 
          unit, 
          conversion_factor: 1 
        });
        itemsMap[itemName.trim().toLowerCase()] = itemId;
      }
      
      if (!groupedStocktakes[dateStr.trim()]) {
        groupedStocktakes[dateStr.trim()] = {
          date: dateStr.trim(),
          items: []
        };
      }
      
      groupedStocktakes[dateStr.trim()].items.push({
        itemId,
        quantity
      });
    }
    
    // Insert grouped snapshots
    let importCount = 0;
    for (const dateKey of Object.keys(groupedStocktakes)) {
      const gs = groupedStocktakes[dateKey];
      const snapshotId = await getNextId('inventory_snapshot');
      
      const { error: pErr } = await supabase
        .from('inventory_snapshot')
        .insert({ id: snapshotId, snapshot_date: gs.date });
        
      if (pErr) {
        console.error('Error inserting CSV parent stocktake:', pErr);
        continue;
      }
      
      for (const item of gs.items) {
        const detailId = await getNextId('inventory_snapshot_detail');
        await supabase.from('inventory_snapshot_detail').insert({
          id: detailId,
          snapshot_id: snapshotId,
          inventory_item_id: item.itemId,
          quantity: item.quantity
        });
      }
      importCount++;
    }
    
    req.session.success_msg = `Successfully imported ${importCount} stocktake snapshots from CSV.`;
  } catch (err) {
    console.error('Stocktake CSV import error:', err);
    req.session.error_msg = 'Error parsing and inserting CSV. Please verify file structure.';
  } finally {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  }
  res.redirect('/stocktakes');
});

// --- FINISHED GOODS ROUTES ---

app.get('/finished-goods', async (req, res) => {
  try {
    // 1. Fetch products list for creation modal
    const products = await supabase.from('products').select('*').order('name');
    
    // 2. Fetch snapshots joined with details and products
    const { data: snapshots, error } = await supabase
      .from('finished_goods_snapshot')
      .select(`
        id,
        snapshot_date,
        unit_cost,
        details: finished_goods_snapshot_detail (
          id,
          quantity,
          products ( id, name, unit, conversion_to_5l )
        )
      `)
      .order('snapshot_date', { ascending: false });
      
    if (error) throw error;
    
    // Calculate total converted volume for each finished goods stocktake
    if (snapshots) {
      snapshots.forEach(snap => {
        snap.total_5l_eq = calculateFgVolume(snap.details);
      });
    }

    res.render('finished_goods', {
      title: 'Finished Goods Stocktakes',
      activePage: 'finished-goods',
      snapshots: snapshots || [],
      products: products.data || []
    });
  } catch (err) {
    console.error(err);
    res.render('finished_goods', {
      title: 'Finished Goods Stocktakes',
      activePage: 'finished-goods',
      snapshots: [],
      products: [],
      error_msg: 'Failed to retrieve finished goods snapshots.'
    });
  }
});

app.post('/finished-goods/add', async (req, res) => {
  try {
    const { snapshot_date, unit_cost } = req.body;
    
    // 1. Insert into finished_goods_snapshot
    const snapshotId = await getNextId('finished_goods_snapshot');
    const { error: parentErr } = await supabase
      .from('finished_goods_snapshot')
      .insert({ 
        id: snapshotId, 
        snapshot_date, 
        unit_cost: parseFloat(unit_cost) || 0 
      });
      
    if (parentErr) throw parentErr;
    
    // 2. Scan body to insert product quantities
    const keys = Object.keys(req.body);
    for (const key of keys) {
      if (key.startsWith('qty_')) {
        const productId = key.split('_')[1];
        const quantity = parseInt(req.body[key]) || 0;
        
        if (quantity >= 0) {
          const detailId = await getNextId('finished_goods_snapshot_detail');
          const { error: childErr } = await supabase
            .from('finished_goods_snapshot_detail')
            .insert({
              id: detailId,
              snapshot_id: snapshotId,
              product_id: Number(productId),
              quantity
            });
            
          if (childErr) console.error(`Error inserting details for product ID ${productId}:`, childErr);
        }
      }
    }
    
    req.session.success_msg = 'Finished goods counts saved successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to save finished goods counts.';
  }
  res.redirect('/finished-goods');
});

app.post('/finished-goods/delete/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    await supabase.from('finished_goods_snapshot_detail').delete().eq('snapshot_id', id);
    const { error } = await supabase.from('finished_goods_snapshot').delete().eq('id', id);
    
    if (error) throw error;
    req.session.success_msg = 'Finished goods stocktake deleted successfully.';
  } catch (err) {
    console.error(err);
    req.session.error_msg = 'Failed to delete finished goods snapshot.';
  }
  res.redirect('/finished-goods');
});

// --- REPORTING MODULE ---

app.get('/reports', async (req, res) => {
  try {
    // 1. Gather monthly purchases cost
    // Fetch all purchases and details to group them in Node
    const { data: purchaseData } = await supabase
      .from('inventory_in')
      .select(`
        inventory_date,
        details: inventory_in_detail ( total_cost )
      `);
      
    const monthlyMap = {}; // Key: "YYYY-MM" -> Total cost
    if (purchaseData) {
      purchaseData.forEach(p => {
        const monthKey = p.inventory_date.substring(0, 7); // e.g. "2026-06"
        let receiptTotal = 0;
        if (p.details) {
          p.details.forEach(d => receiptTotal += Number(d.total_cost || 0));
        }
        monthlyMap[monthKey] = (monthlyMap[monthKey] || 0) + receiptTotal;
      });
    }
    
    const monthlyPurchasesData = Object.keys(monthlyMap).sort().map(month => ({
      month,
      total: monthlyMap[month]
    }));

    // 2. Gather Supplier cost allocation
    const { data: supplierCostData } = await supabase
      .from('inventory_in')
      .select(`
        suppliers ( name ),
        details: inventory_in_detail ( total_cost )
      `);
      
    const supplierMap = {};
    if (supplierCostData) {
      supplierCostData.forEach(p => {
        const sName = p.suppliers ? p.suppliers.name : 'Unknown';
        let receiptTotal = 0;
        if (p.details) {
          p.details.forEach(d => receiptTotal += Number(d.total_cost || 0));
        }
        supplierMap[sName] = (supplierMap[sName] || 0) + receiptTotal;
      });
    }
    
    const supplierAllocationData = Object.keys(supplierMap).map(supplier => ({
      supplier,
      total: supplierMap[supplier]
    }));

    // 3. Gather Chili derived stock trends
    const { data: snapshotData } = await supabase
      .from('inventory_snapshot')
      .select(`
        snapshot_date,
        details: inventory_snapshot_detail (
          quantity,
          inventory_items ( name )
        )
      `)
      .order('snapshot_date', { ascending: true });

    const chiliTrendData = [];
    if (snapshotData) {
      snapshotData.forEach(st => {
        chiliTrendData.push({
          date: st.snapshot_date,
          total: calculateChiliTotal(st.details)
        });
      });
    }

    // 4. Gather Finished Goods converted volume trend
    const { data: fgSnapshotData } = await supabase
      .from('finished_goods_snapshot')
      .select(`
        snapshot_date,
        details: finished_goods_snapshot_detail (
          quantity,
          products ( conversion_to_5l )
        )
      `)
      .order('snapshot_date', { ascending: true });

    const fgTrendData = [];
    if (fgSnapshotData) {
      fgSnapshotData.forEach(snap => {
        fgTrendData.push({
          date: snap.snapshot_date,
          total: calculateFgVolume(snap.details)
        });
      });
    }

    res.render('reports', {
      title: 'Reporting',
      activePage: 'reports',
      monthlyPurchasesData,
      supplierAllocationData,
      chiliTrendData,
      fgTrendData
    });
  } catch (err) {
    console.error('Reporting error:', err);
    res.render('reports', {
      title: 'Reporting',
      activePage: 'reports',
      monthlyPurchasesData: [],
      supplierAllocationData: [],
      chiliTrendData: [],
      fgTrendData: [],
      error_msg: 'Failed to generate charts data.'
    });
  }
});

// Run server
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
