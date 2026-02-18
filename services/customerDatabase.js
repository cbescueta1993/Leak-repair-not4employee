import * as SQLite from 'expo-sqlite';
import ApiService from './ApiService';
import SecureDataService from './SecureDataService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import AuthService from './AuthService';

class CustomerDatabase {
    constructor() {
        this.tableName = 'customers';
        this.db = null;
    }

    async getDb() {
        if (!this.db) {
            this.db = await SQLite.openDatabaseAsync('dcwd_customers.db');
        }
        return this.db;
    }

    /**
     * Initialize the database table
     */
    async init() {
        try {
            const db = await this.getDb();
            await db.execAsync(`
                PRAGMA journal_mode = WAL;
                CREATE TABLE IF NOT EXISTS ${this.tableName} (
                    gid INTEGER PRIMARY KEY,
                    accountNumber TEXT,
                    name TEXT,
                    dma TEXT,
                    wss TEXT,
                    address TEXT,
                    meterNumber TEXT,
                    connectionClass TEXT,
                    status TEXT,
                    geometry TEXT,
                    latitude REAL,
                    longitude REAL
                );
            `);
            console.log('Customer table initialized');
            return true;
        } catch (error) {
            console.error('Error creating customer table:', error);
            return false;
        }
    }

    async initialize() {
        return this.init();
    }

    /**
     * Get total customer count
     */
    async getCustomerCount() {
        try {
            const db = await this.getDb();
            // Check if table exists
            const tableCheck = await db.getFirstAsync(`SELECT name FROM sqlite_master WHERE type='table' AND name='${this.tableName}'`);
            if (!tableCheck) return 0;

            const result = await db.getFirstAsync(`SELECT COUNT(*) as count FROM ${this.tableName}`);
            return result?.count || 0;
        } catch (error) {
            console.error('Error getting customer count:', error);
            return 0;
        }
    }

    /**
     * Clear all data
     */
    async clearDatabase() {
        try {
            const db = await this.getDb();
            await db.runAsync(`DELETE FROM ${this.tableName}`);
            return true;
        } catch (error) {
            console.error('Error clearing database:', error);
            throw error;
        }
    }

    /**
     * Download and save customers from API
     * Follows steps: Auth -> Get Count -> Batch Process -> Append JSON -> Encrypt -> Insert
     */
    async downloadAndSaveCustomers(onProgress) {
        try {
            console.log('Starting customer database download...');

            // Ensure table exists
            await this.init();

            // Step 1: Auth first
            const token = await AuthService.getToken();
            if (!token) {
                throw new Error('User not authenticated');
            }

            // Step 2: Get customer pageindex 0 to get the count
            // Using pageSize 1 just to get the totalCount metadata
            const countResponse = await ApiService.get(`/admin/Customer/paginate?pageIndex=1&pageSize=1&_t=${Date.now()}`);

            if (!countResponse.ok) {
                throw new Error(`Failed to fetch count: ${countResponse.status}`);
            }

            const countData = await countResponse.json();
            console.log('Count response:', JSON.stringify(countData));

            const totalCount = countData.data?.count || countData.data?.totalCount || 0;

            console.log(`Total customers to download: ${totalCount}`);

            if (totalCount === 0) {
                return { success: true, count: 0 };
            }

            // Calculate total pages (Step 2)
            const pageSize = 2000;
            const totalPages = Math.ceil(totalCount / pageSize);
            console.log(`Total pages: ${totalPages}`);

            let processedRecords = 0;
            let completedPages = 0;

            // Helper function to fetch a page with retry
            const fetchPage = async (page) => {
                let retries = 3;
                while (retries > 0) {
                    try {
                        const percentage = Math.round(((page + 1) / totalPages) * 100);
                        console.log(`Fetching page ${page + 1}/${totalPages} (${percentage}%)...`);

                        // API is 1-based, so we request page + 1
                        const response = await ApiService.get(`/admin/Customer/paginate?pageIndex=${page + 1}&pageSize=${pageSize}&_t=${Date.now()}`);

                        if (!response.ok) {
                            throw new Error(`Status ${response.status}`);
                        }

                        const pageJson = await response.json();
                        const data = pageJson.data?.data || [];
                        return data;
                    } catch (pageError) {
                        console.error(`Error fetching page ${page + 1} (Attempt ${4 - retries}):`, pageError);
                        retries--;
                        if (retries === 0) return null;
                        await new Promise(r => setTimeout(r, 1000)); // Wait 1s before retry
                    }
                }
                return null;
            };

            // Step 3: Batch process
            const CONCURRENCY = 10; // Increased concurrency for speed
            for (let i = 0; i < totalPages; i += CONCURRENCY) {
                const batchPromises = [];
                for (let j = 0; j < CONCURRENCY && (i + j) < totalPages; j++) {
                    batchPromises.push(fetchPage(i + j));
                }

                // Wait for all fetches in this batch
                const results = await Promise.all(batchPromises);
                const validPages = results.filter(p => p !== null);

                // Encrypt all pages in parallel to speed up processing
                const encryptedPages = await Promise.all(validPages.map(async (customers) => {
                    if (!customers || customers.length === 0) return [];
                    return Promise.all(customers.map(async (c) => {
                        const encName = await SecureDataService.encryptString(c.name || '');
                        const encAddress = await SecureDataService.encryptString(c.address || '');
                        const encMeter = await SecureDataService.encryptString(c.meterNumber || '');
                        const encAccount = await SecureDataService.encryptString(c.accountNumber || '');

                        return {
                            ...c,
                            name: encName,
                            address: encAddress,
                            meterNumber: encMeter,
                            accountNumber: encAccount
                        };
                    }));
                }));

                // Process results sequentially to avoid SQLite transaction locking issues
                for (const encryptedCustomers of encryptedPages) {
                    if (encryptedCustomers.length > 0) {
                        try {
                            // Fast insert (Sequential)
                            await this.bulkInsert(encryptedCustomers);
                            processedRecords += encryptedCustomers.length;
                        } catch (insertError) {
                            console.error('Error inserting batch:', insertError);
                        }
                    }

                    completedPages++;
                    if (onProgress) {
                        onProgress(completedPages, totalPages, processedRecords);
                    }
                }
            }

            // Save download date
            await AsyncStorage.setItem('@customer_download_date', new Date().toDateString());

            return { success: true, count: processedRecords };

        } catch (error) {
            console.error('Download service error:', error);
            return { success: false, error: error.message };
        }
    }

    /**
     * Search customers by query (decrypts on the fly)
     */
    async searchCustomers(query) {
        if (!query || query.length < 2) return [];

        try {
            const db = await this.getDb();

            // Check if table exists
            const tableCheck = await db.getFirstAsync(
                `SELECT name FROM sqlite_master WHERE type='table' AND name='${this.tableName}'`
            );
            if (!tableCheck) {
                console.log('Table does not exist');
                return [];
            }

            console.log('Table exists, fetching all rows...');

            // Get all rows at once (more reliable than getEachAsync)
            const allRows = await db.getAllAsync(`SELECT * FROM ${this.tableName}`);

            console.log(`Found ${allRows?.length || 0} total rows in database`);

            if (!allRows || allRows.length === 0) {
                console.log('No rows in table');
                return [];
            }

            const results = [];
            const lowerQuery = query.toLowerCase();

            for (const row of allRows) {
                try {
                    // Decrypt fields
                    const name = SecureDataService.decryptStringSync(row.name);
                    const account = SecureDataService.decryptStringSync(row.accountNumber);
                    const meter = SecureDataService.decryptStringSync(row.meterNumber);
                    const address = SecureDataService.decryptStringSync(row.address);

                    // Debug first row
                    if (results.length === 0) {
                        console.log('First row decrypted:', { name, account, meter, address });
                    }

                    // Check if any field matches
                    if (
                        (name && name.toLowerCase().includes(lowerQuery)) ||
                        (account && account.toLowerCase().includes(lowerQuery)) ||
                        (meter && meter.toLowerCase().includes(lowerQuery)) ||
                        (address && address.toLowerCase().includes(lowerQuery))
                    ) {
                        results.push({
                            ...row,
                            name,
                            accountNumber: account,
                            meterNumber: meter,
                            address
                        });

                        // Stop at 20 results
                        if (results.length >= 20) {
                            break;
                        }
                    }
                } catch (decryptError) {
                    console.error('Decryption error for row:', decryptError);
                    continue; // Skip this row and continue with others
                }
            }

            console.log(`Search for "${query}" returned ${results.length} results`);
            return results;

        } catch (error) {
            console.error('Search processing error:', error);
            return [];
        }
    }

    /**
     * Bulk insert customers into SQLite
     */
    async bulkInsert(customers) {
        if (!customers || customers.length === 0) return;

        const db = await this.getDb();

        try {
            await db.withTransactionAsync(async () => {
                // SQLite has a limit on variables, so we chunk the inserts
                const chunkSize = 80; // Increased chunk size for faster inserts (80 * 12 = 960 params < 999 limit)

                for (let i = 0; i < customers.length; i += chunkSize) {
                    const chunk = customers.slice(i, i + chunkSize);
                    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
                    const values = [];

                    chunk.forEach(c => {
                        values.push(
                            c.gid ?? null,
                            c.accountNumber ?? null,
                            c.name ?? null,
                            c.dma ?? null,
                            c.wss ?? null,
                            c.address ?? null,
                            c.meterNumber ?? null,
                            c.connectionClass ?? null,
                            c.status ?? null,
                            c.geometry ?? null,
                            !isNaN(parseFloat(c.latitude)) ? parseFloat(c.latitude) : null,
                            !isNaN(parseFloat(c.longitude)) ? parseFloat(c.longitude) : null
                        );
                    });

                    await db.runAsync(
                        `INSERT OR REPLACE INTO ${this.tableName} 
                        (gid, accountNumber, name, dma, wss, address, meterNumber, connectionClass, status, geometry, latitude, longitude) 
                        VALUES ${placeholders}`,
                        values
                    );
                }
            });
        } catch (error) {
            console.error('Bulk insert error:', error);
            throw error;
        }
    }
}

export default new CustomerDatabase();
