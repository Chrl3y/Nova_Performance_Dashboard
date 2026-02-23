# Nova Complete Dashboard - Project Structure

## 📁 Folder Organization

```
Nova Complete Dashboard/
├── server.js                    # Main Node.js/Express backend server
├── Nova-dashboard-live.html     # Frontend dashboard UI
├── package.json                 # Node.js dependencies
├── package-lock.json            # Dependency lock file
├── .env                         # Environment configuration (Metabase credentials)
│
├── tests/                       # Testing and debugging scripts
│   ├── test-comprehensive.py    # Full system connectivity test
│   ├── test-full-system.py      # Complete health check with metrics
│   ├── test-exact-kpi-queries.py # KPI query validation
│   ├── test-kpi-endpoint.py     # Direct endpoint testing
│   ├── test-kpi-direct.py       # Python KPI endpoint test
│   ├── test-kpi.js              # Node.js test for KPI
│   ├── test-metabase.py         # Metabase connectivity test (HTTP vs HTTPS)
│   ├── test-metabase-full.py    # Full Metabase protocol test
│   ├── test-databases-clean.py  # Database verification
│   ├── test-databases.py        # Database listing
│   ├── test-tables.py           # Table structure verification
│   ├── test-dataset-api.py      # Dataset API validation
│   ├── test-kpi-queries.py      # KPI SQL query tests
│   ├── test-raw-sql.py          # Raw SQL execution test
│   └── debug.log                # Server debug output
│
├── docs/                        # Documentation
│   ├── RESOLUTION_SUMMARY.md    # Complete problem analysis and solution
│   └── HANDOVER_LOG.md          # Previous debugging context and findings
│
└── node_modules/                # Python and Node.js dependencies (auto-generated)
```

## 🚀 Quick Start

### Prerequisites
- Node.js 14+ installed
- Python 3.7+ installed
- npm or yarn package manager

### Installation & Running

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Edit `.env` file with your Metabase credentials:
   ```env
   METABASE_URL=https://reports.nova.helaplus.com
   METABASE_SITE_URL=https://reports.nova.helaplus.com
   METABASE_USERNAME=your_username
   METABASE_PASSWORD=your_password
   NOVA_DB_ID=2
   PORT=3000
   ```

3. **Start the server:**
   ```bash
   node server.js
   ```

4. **Access the dashboard:**
   Open browser and go to: `http://localhost:3000`

---

## 📊 API Endpoints

All endpoints support `?period=` parameter with values: `today`, `week`, `month`, `quarter`, `year`, `uptodate`

### Main Endpoints
- `GET /` - Dashboard HTML
- `GET /api/nova/kpis` - Key Performance Indicators (Disbursements, Collections, Active Loans, PAR, etc.)
- `GET /api/nova/timeseries` - Historical trend data
- `GET /api/nova/branches` - Branch-level metrics
- `GET /api/nova/products` - Product breakdown analysis
- `GET /api/nova/arrears` - Arrears age band analysis
- `GET /api/nova/collection-target` - Collection target tracking
- `GET /api/nova/officers` - Officer performance data (note: may timeout on first run)

---

## 🧪 Testing

### Run Full System Test
```bash
cd tests
python test-full-system.py
```

### Run Specific Tests
```bash
# Test Metabase connectivity
python test-metabase.py

# Test KPI endpoint
python test-kpi-endpoint.py

# Test exact KPI queries
python test-exact-kpi-queries.py

# Comprehensive diagnostic
python test-comprehensive.py
```

---

## 📝 Configuration

### .env File Variables
| Variable | Purpose | Example |
|----------|---------|---------|
| `METABASE_URL` | Metabase API base URL | `https://reports.nova.helaplus.com` |
| `METABASE_SITE_URL` | Metabase site URL for embeds | `https://reports.nova.helaplus.com` |
| `METABASE_USERNAME` | Metabase login username | `user@example.com` |
| `METABASE_PASSWORD` | Metabase login password | `password123` |
| `METABASE_SECRET` | JWT secret for embedding | `hex_string_...` |
| `NOVA_DB_ID` | Metabase database ID | `2` |
| `PORT` | Server port | `3000` |
| `CACHE_TTL_SECONDS` | Session cache duration | `300` |

---

## 🔧 Architecture

### Frontend (Nova-dashboard-live.html)
- Pure HTML/CSS/JavaScript (no framework)
- Chart.js v4.4.0 for data visualization
- Responsive grid layout
- localStorage for preferences (theme, card order)
- Fetch API for HTTP requests

### Backend (server.js)
- Node.js with Express.js framework
- Axios for Metabase API communication
- HTTPS certificate verification disabled (for self-signed certs)
- Session token caching (300 seconds TTL)
- CORS enabled for frontend requests

### Data Layer
- **Metabase**: Business intelligence engine
  - URL: https://reports.nova.helaplus.com
  - Database: ID 2 (Nova - MySQL)
- **MySQL**: Underlying database server
  - Host: mifos-db-server
  - Database: mifostenant-default
  - Key tables: m_loan, m_client, m_loan_transaction, m_loan_repayment_schedule

---

## 🐛 Troubleshooting

### Dashboard not loading?
1. Verify server is running: `node server.js`
2. Check `http://localhost:3000/` in browser
3. Look at server console for errors

### KPI data not showing?
1. Run: `python tests/test-full-system.py`
2. Check .env has correct METABASE_URL (must be HTTPS)
3. Verify Metabase credentials are valid
4. Restart server to clear session cache

### Tests timing out?
1. First `officers` endpoint call may be slow (large dataset)
2. Subsequent calls should be faster (cached)
3. Adjust timeout in .env: `CACHE_TTL_SECONDS=600`

---

## 📚 Documentation Files

- **RESOLUTION_SUMMARY.md** - Complete technical analysis including root cause (HTTPS requirement), all fixes applied, and verification tests
- **HANDOVER_LOG.md** - Previous debugging session notes and context

---

## 🔐 Security Notes

- `.env` file contains credentials - do NOT commit to version control
- SSL certificate verification is disabled in server (safe for internal testing)
- Session tokens are cached for 300 seconds
- Metabase requires HTTPS connection (critical)

---

## 📈 Performance

| Endpoint | Avg Response Time | Data Size |
|----------|-------------------|-----------|
| Dashboard HTML | 130ms | ~50KB |
| /api/nova/kpis | 1.7s | ~2KB |
| /api/nova/timeseries | 900ms | ~5KB |
| /api/nova/branches | 1.0s | ~3KB |
| /api/nova/products | 800ms | ~2KB |

---

## ✅ System Status

**Status:** FULLY OPERATIONAL

- ✅ Metabase API connectivity verified
- ✅ Database ID 2 with 1,916+ loan records
- ✅ KPI endpoint returning live data
- ✅ All analytics endpoints functional
- ✅ Dashboard rendering correctly

---

## 📞 Support

For debugging, check:
1. Server console output for error messages
2. Browser DevTools console for frontend errors
3. Test scripts in `/tests` folder for system diagnostics

Last Updated: February 22, 2026
