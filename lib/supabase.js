const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn('WARNING: SUPABASE_URL or SUPABASE_KEY is missing in your .env file.');
}

const supabase = createClient(
  supabaseUrl || 'https://placeholder-url.supabase.co',
  supabaseKey || 'placeholder-key'
);

/**
 * Helper to get the next ID for a table (since ddl.sql doesn't specify IDENTITY or SERIAL).
 * It finds the maximum ID and returns maxId + 1. If empty, returns 1.
 * @param {string} tableName 
 * @returns {Promise<number>}
 */
async function getNextId(tableName) {
  try {
    const { data, error } = await supabase
      .from(tableName)
      .select('id')
      .order('id', { ascending: false })
      .limit(1);
      
    if (error) {
      console.error(`Error querying max ID for ${tableName}, falling back to timestamp:`, error);
      return Date.now();
    }
    
    if (data && data.length > 0) {
      return Number(data[0].id) + 1;
    }
    return 1;
  } catch (err) {
    console.error(`Exception in getNextId for ${tableName}:`, err);
    return Date.now();
  }
}

module.exports = {
  supabase,
  getNextId
};
