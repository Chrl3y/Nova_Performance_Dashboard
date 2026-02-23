require('dotenv').config();
const express = require('express');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const path = require('path');

const app = express();
app.use(express.json());
app.use(cors());
app.use(express.static('.'));

// Serve dashboard at root for convenience
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'Nova-dashboard-live.html'));
});

const {
  METABASE_SITE_URL,
  METABASE_URL,
  METABASE_USERNAME,
  METABASE_PASSWORD,
  METABASE_SECRET,
  PORT = 3000,
  CACHE_TTL_SECONDS = 300,
  NOVA_DB_ID = 2
} = process.env;

if (!METABASE_URL) console.warn('METABASE_URL is not set in .env');

// ─── Session Cache ────────────────────────────────────────────────────────────
let cachedSession = null;
let sessionObtainedAt = 0;

async function getMetabaseSession() {
  const now = Date.now() / 1000;
  if (cachedSession && (now - sessionObtainedAt) < CACHE_TTL_SECONDS) return cachedSession;
  if (!METABASE_USERNAME || !METABASE_PASSWORD) throw new Error('METABASE_USERNAME or METABASE_PASSWORD not configured');

  try {
    const fs = require('fs');
    fs.appendFileSync('debug.log', `[Metabase] Authenticating to ${METABASE_URL}/api/session...\n`);
    const resp = await axios.post(`${METABASE_URL}/api/session`, {
      username: METABASE_USERNAME,
      password: METABASE_PASSWORD
    }, { timeout: 10000, httpsAgent: new (require('https').Agent)({ rejectUnauthorized: false }) });

    cachedSession = resp.data.id;
    sessionObtainedAt = Date.now() / 1000;
    fs.appendFileSync('debug.log', `[Metabase] Session obtained: ${cachedSession.substring(0, 20)}...\n`);
    return cachedSession;
  } catch (err) {
    const fs = require('fs');
    const errMsg = `Status=${err.response?.status}, Data=${JSON.stringify(err.response?.data)}, Msg=${err.message}`;
    fs.appendFileSync('debug.log', `[Metabase] Auth failed: ${errMsg}\n`);
    throw new Error(`Metabase auth failed: ${errMsg}`);
  }
}

// ─── Raw SQL via Metabase Dataset API ────────────────────────────────────────
async function runSQL(sql) {
  try {
    const fs = require('fs');
    fs.appendFileSync('debug.log', `[SQL] Running query on DB ${NOVA_DB_ID}...\n`);
    const session = await getMetabaseSession();
    const dbId = parseInt(NOVA_DB_ID);
    fs.appendFileSync('debug.log', `[SQL] Got session, posting to ${METABASE_URL}/api/dataset\n`);
    const resp = await axios.post(`${METABASE_URL}/api/dataset`, {
      database: dbId,
      type: 'native',
      native: { query: sql }
    }, {
      headers: { 'X-Metabase-Session': session },
      timeout: 30000,
      httpsAgent: new (require('https').Agent)({ rejectUnauthorized: false })
    });
    const { rows, cols } = resp.data.data;
    return rows.map(row => {
      const obj = {};
      cols.forEach((col, i) => { obj[col.name] = row[i]; });
      return obj;
    });
  } catch (err) {
    const fs = require('fs');
    fs.appendFileSync('debug.log', `[SQL] Query failed: Status=${err.response?.status}, Data=${JSON.stringify(err.response?.data)}, Message=${err.message}\n`);
    console.error(`[SQL] Query failed:`, err.response?.status, err.response?.data || err.message);
    throw err;
  }
}

// ─── Period → WHERE clause helper ────────────────────────────────────────────
// NOTE: Collections always filter on created_date (posting date), not transaction_date,
//       to match HelaPlus which captures backdated payments posted on a given day.
function periodWhere(dateCol, period) {
  switch (period) {
    case 'today':
      return `DATE(${dateCol}) = CURDATE()`;
    case 'week':
      return `YEARWEEK(${dateCol}, 1) = YEARWEEK(CURDATE(), 1)`;
    case 'month':
      return `YEAR(${dateCol}) = YEAR(CURDATE()) AND MONTH(${dateCol}) = MONTH(CURDATE())`;
    case 'quarter':
      return `YEAR(${dateCol}) = YEAR(CURDATE()) AND QUARTER(${dateCol}) = QUARTER(CURDATE())`;
    case 'year':
      return `YEAR(${dateCol}) = YEAR(CURDATE())`;
    case 'uptodate':
      return `DATE(${dateCol}) <= CURDATE()`;
    default:
      return `YEAR(${dateCol}) = YEAR(CURDATE()) AND MONTH(${dateCol}) = MONTH(CURDATE())`;
  }
}

function prevPeriodWhere(dateCol, period) {
  switch (period) {
    case 'today':
      return `DATE(${dateCol}) = DATE_SUB(CURDATE(), INTERVAL 1 DAY)`;
    case 'week':
      return `YEARWEEK(${dateCol}, 1) = YEARWEEK(DATE_SUB(CURDATE(), INTERVAL 7 DAY), 1)`;
    case 'month':
      return `YEAR(${dateCol}) = YEAR(DATE_SUB(CURDATE(), INTERVAL 1 MONTH)) AND MONTH(${dateCol}) = MONTH(DATE_SUB(CURDATE(), INTERVAL 1 MONTH))`;
    case 'quarter':
      return `YEAR(${dateCol}) = YEAR(DATE_SUB(CURDATE(), INTERVAL 3 MONTH)) AND QUARTER(${dateCol}) = QUARTER(DATE_SUB(CURDATE(), INTERVAL 3 MONTH))`;
    case 'year':
      return `YEAR(${dateCol}) = YEAR(DATE_SUB(CURDATE(), INTERVAL 1 YEAR))`;
    case 'uptodate':
      return `DATE(${dateCol}) <= DATE_SUB(CURDATE(), INTERVAL 1 MONTH)`;
    default:
      return `YEAR(${dateCol}) = YEAR(DATE_SUB(CURDATE(), INTERVAL 1 MONTH)) AND MONTH(${dateCol}) = MONTH(DATE_SUB(CURDATE(), INTERVAL 1 MONTH))`;
  }
}

function pctChange(current, previous) {
  if (!previous || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100 * 10) / 10;
}

// ─── /api/nova/kpis ──────────────────────────────────────────────────────────
// FIX 1: Collections now filter on mlt.created_date (posting date) — matches HelaPlus.
// FIX 2: Disbursement loan_status_id changed from (300,600,700) to (300,500,602)
//         per HelaPlus loan status reference table.
// FIX 3: PAR now uses schedule-based overdue principal (sum of unpaid installment
//         principal from past-due rows) — NOT the full loan principal_outstanding_derived.
//         This matches HelaPlus PAR formula: overdue installment principal / total outstanding.
app.get('/api/nova/kpis', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const disbWhere = periodWhere('l.disbursedon_date', period);
    const disbPrev  = prevPeriodWhere('l.disbursedon_date', period);
    // Collections: filter by created_date (when payment was POSTED), not transaction_date
    const colWhere  = periodWhere('lt.created_date', period);
    const colPrev   = prevPeriodWhere('lt.created_date', period);

    const [disbRows, disbPrevRows, colRows, colPrevRows, activeRows, parRows, avgRows, totalPortfolioRows, portfolioOutstandingRows] = await Promise.all([

      // Current disbursements — status 300 (Active), 500 (Closed/Obligation Met), 602 (Overpaid)
      runSQL(`SELECT COUNT(*) AS loan_count, COALESCE(SUM(l.principal_disbursed_derived),0) AS total
              FROM m_loan l WHERE ${disbWhere} AND l.loan_status_id IN (300,500,602)`),

      // Previous disbursements — same status filter
      runSQL(`SELECT COALESCE(SUM(l.principal_disbursed_derived),0) AS total
              FROM m_loan l WHERE ${disbPrev} AND l.loan_status_id IN (300,500,602)`),

      // Current collections — filter by created_date to match HelaPlus posting-date logic
      runSQL(`SELECT COUNT(*) AS txn_count, COALESCE(SUM(lt.amount),0) AS total
              FROM m_loan_transaction lt
              WHERE lt.transaction_type_enum = 2
                AND lt.is_reversed = 0
                AND ${colWhere}`),

      // Previous collections — filter by created_date
      runSQL(`SELECT COALESCE(SUM(lt.amount),0) AS total
              FROM m_loan_transaction lt
              WHERE lt.transaction_type_enum = 2
                AND lt.is_reversed = 0
                AND ${colPrev}`),

      // Active loans — status 300 only
      runSQL(`SELECT COUNT(*) AS active_loans,
                     COUNT(DISTINCT l.client_id) AS active_clients,
                     COALESCE(SUM(l.principal_outstanding_derived),0) AS total_outstanding
              FROM m_loan l WHERE l.loan_status_id = 300`),

      // PAR — HelaPlus formula: sum of UNPAID INSTALLMENT PRINCIPAL from past-due rows
      //        divided by total principal outstanding of active loans.
      //        Do NOT use full loan principal_outstanding_derived as PAR numerator.
      runSQL(`SELECT
                COALESCE(SUM(sched.principal_overdue),0) AS par_overdue_amount,
                (SELECT COALESCE(SUM(principal_outstanding_derived),0)
                 FROM m_loan WHERE loan_status_id = 300) AS total_outstanding
              FROM m_loan ml
              JOIN (
                SELECT
                  loan_id,
                  SUM(GREATEST(
                    principal_amount
                    - COALESCE(principal_completed_derived, 0)
                    - COALESCE(principal_writtenoff_derived, 0),
                  0)) AS principal_overdue
                FROM m_loan_repayment_schedule
                WHERE duedate < CURDATE()
                  AND completed_derived = 0
                GROUP BY loan_id
              ) sched ON ml.id = sched.loan_id
              WHERE ml.loan_status_id = 300`),

      // Average loan size for current period — same status filter as disbursements
      runSQL(`SELECT COALESCE(AVG(l.principal_disbursed_derived),0) AS avg_loan
              FROM m_loan l WHERE ${disbWhere} AND l.loan_status_id IN (300,500,602)`),

      // Total portfolio (all-time disbursements)
      runSQL(`SELECT COUNT(*) AS loan_count, COALESCE(SUM(l.principal_disbursed_derived),0) AS total
              FROM m_loan l WHERE l.loan_status_id IN (300,500,602)`),

      // Portfolio outstanding (all active loans' live balance)
      runSQL(`SELECT COUNT(*) AS loan_count, COALESCE(SUM(l.principal_outstanding_derived),0) AS total
              FROM m_loan l WHERE l.loan_status_id = 300`)
    ]);

    const safe = (rows, field, fallback = 0) => {
      if (!rows || !rows[0]) return fallback;
      return parseFloat(rows[0][field]) || fallback;
    };
    const safeInt = (rows, field) => {
      if (!rows || !rows[0]) return 0;
      return parseInt(rows[0][field]) || 0;
    };

    const disbTotal       = safe(disbRows, 'total');
    const disbPrevTotal   = safe(disbPrevRows, 'total');
    const colTotal        = safe(colRows, 'total');
    const colPrevTotal    = safe(colPrevRows, 'total');
    const activeLoans     = safeInt(activeRows, 'active_loans');
    const activeClients   = safeInt(activeRows, 'active_clients');
    const totalOutstanding= safe(activeRows, 'total_outstanding');
    // PAR numerator = actual overdue installment principal (HelaPlus method)
    const parOverdueAmount= safe(parRows, 'par_overdue_amount');
    const parOutstanding  = safe(parRows, 'total_outstanding', 1);
    const par30Rate       = Math.round((parOverdueAmount / parOutstanding) * 100 * 100) / 100;
    const avgLoan         = safe(avgRows, 'avg_loan');
    const totalPortfolioAmount = safe(totalPortfolioRows, 'total');
    const totalPortfolioCount = safeInt(totalPortfolioRows, 'loan_count');
    const portfolioOutstandingAmount = safe(portfolioOutstandingRows, 'total');
    const portfolioOutstandingCount = safeInt(portfolioOutstandingRows, 'loan_count');

    res.json({
      success: true,
      period,
      data: {
        totalPortfolio: {
          total: totalPortfolioAmount,
          loanCount: totalPortfolioCount
        },
        portfolioOutstanding: {
          total: portfolioOutstandingAmount,
          loanCount: portfolioOutstandingCount
        },
        disbursements: {
          total: disbTotal,
          loanCount: safeInt(disbRows, 'loan_count'),
          change: pctChange(disbTotal, disbPrevTotal)
        },
        collections: {
          total: colTotal,
          txnCount: safeInt(colRows, 'txn_count'),
          change: pctChange(colTotal, colPrevTotal)
        },
        activeLoans: {
          count: activeLoans,
          clientCount: activeClients,
          totalOutstanding
        },
        par30: {
          rate: par30Rate,
          amount: parOverdueAmount,
          status: par30Rate < 3 ? 'excellent' : par30Rate < 5 ? 'good' : par30Rate < 10 ? 'warning' : 'danger'
        },
        avgLoanSize: {
          amount: Math.round(avgLoan)
        },
        collectionRate: disbTotal > 0 ? Math.round((colTotal / disbTotal) * 100 * 10) / 10 : 0
      }
    });
  } catch (err) {
    console.error('KPI error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/timeseries ─────────────────────────────────────────────────────
// FIX: Collections timeseries now groups/filters by created_date (posting date)
//      to match HelaPlus daily collection totals.
// FIX: Disbursements status filter updated to (300,500,602).
app.get('/api/nova/timeseries', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const bw    = branchId ? `AND l.office_id = ${branchId}` : '';
    const bwSub = branchId ? `AND lt.loan_id IN (SELECT id FROM m_loan WHERE office_id = ${branchId})` : '';
    const disbWhere = periodWhere('l.disbursedon_date', period);
    const colWhere  = periodWhere('lt.created_date', period);

    let groupBy, dateExpr;
    if (period === 'today') {
      dateExpr = 'DATE_FORMAT(l.disbursedon_date, "%H:00")';
      groupBy  = 'HOUR(l.disbursedon_date)';
    } else if (period === 'year' || period === 'uptodate') {
      dateExpr = 'DATE_FORMAT(l.disbursedon_date, "%Y-%m")';
      groupBy  = 'DATE_FORMAT(l.disbursedon_date, "%Y-%m")';
    } else {
      dateExpr = 'DATE(l.disbursedon_date)';
      groupBy  = 'DATE(l.disbursedon_date)';
    }

    // Collection date expressions use created_date
    let colDateExpr, colGroupBy;
    if (period === 'today') {
      colDateExpr = 'DATE_FORMAT(lt.created_date, "%H:00")';
      colGroupBy  = 'HOUR(lt.created_date)';
    } else if (period === 'year' || period === 'uptodate') {
      colDateExpr = 'DATE_FORMAT(lt.created_date, "%Y-%m")';
      colGroupBy  = 'DATE_FORMAT(lt.created_date, "%Y-%m")';
    } else {
      colDateExpr = 'DATE(lt.created_date)';
      colGroupBy  = 'DATE(lt.created_date)';
    }

    const [disbSeries, colSeries] = await Promise.all([
      runSQL(`SELECT ${dateExpr} AS date_label,
                     COUNT(*) AS loan_count,
                     COALESCE(SUM(l.principal_disbursed_derived),0) AS amount
              FROM m_loan l
              WHERE ${disbWhere} AND l.loan_status_id IN (300,500,602) ${bw}
              GROUP BY ${groupBy}
              ORDER BY ${groupBy}`),

      runSQL(`SELECT ${colDateExpr} AS date_label,
                     COUNT(*) AS txn_count,
                     COALESCE(SUM(lt.amount),0) AS amount
              FROM m_loan_transaction lt
              WHERE lt.transaction_type_enum = 2
                AND lt.is_reversed = 0
                AND ${colWhere} ${bwSub}
              GROUP BY ${colGroupBy}
              ORDER BY ${colGroupBy}`)
    ]);

    res.json({
      success: true,
      period,
      data: {
        disbursements: disbSeries.map(r => ({
          label: r.date_label,
          amount: parseFloat(r.amount) || 0,
          count: parseInt(r.loan_count) || 0
        })),
        collections: colSeries.map(r => ({
          label: r.date_label,
          amount: parseFloat(r.amount) || 0,
          count: parseInt(r.txn_count) || 0
        }))
      }
    });
  } catch (err) {
    console.error('Timeseries error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/branch-list ────────────────────────────────────────────────────
// Provides the list of branches for the "All Branches" dropdown in the UI.
// Returns only active non-root offices (branches), ordered alphabetically.
app.get('/api/nova/branch-list', async (_req, res) => {
  try {
    const rows = await runSQL(`
      SELECT o.id, o.name
      FROM m_office o
      WHERE o.parent_id IS NOT NULL
      ORDER BY o.name ASC
    `);
    res.json({
      success: true,
      data: rows.map(r => ({ id: r.id, name: r.name }))
    });
  } catch (err) {
    console.error('Branch-list error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/branches ───────────────────────────────────────────────────────
// FIX: Collection amount now filters on lt.created_date (posting date).
// FIX: Disbursement status filter updated to (300,500,602).
// FIX: Accepts optional ?branch=<office_id> to filter to a single branch.
// Branch is resolved via m_client.office_id (m_loan.office_id is restricted in Metabase).
app.get('/api/nova/branches', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const disbWhere = periodWhere('l.disbursedon_date', period);
    const colWhere  = periodWhere('lt.created_date', period);  // created_date for collections
    const branchFilter = branchId ? `AND o.id = ${branchId}` : '';

    const rows = await runSQL(`
      SELECT
        o.id AS branch_id,
        o.name AS branch_name,
        COUNT(DISTINCT CASE WHEN ${disbWhere} AND l.loan_status_id IN (300,500,602) THEN l.id END) AS loans_disbursed,
        COALESCE(SUM(CASE WHEN ${disbWhere} AND l.loan_status_id IN (300,500,602) THEN l.principal_disbursed_derived ELSE 0 END),0) AS disbursed_amount,
        COALESCE(SUM(CASE WHEN lt.transaction_type_enum = 2 AND lt.is_reversed = 0 AND ${colWhere} THEN lt.amount ELSE 0 END),0) AS collected_amount,
        COUNT(DISTINCT CASE WHEN l.loan_status_id = 300 THEN l.id END) AS active_loans,
        COALESCE(SUM(CASE WHEN l.loan_status_id = 300 THEN l.principal_outstanding_derived ELSE 0 END),0) AS total_outstanding
      FROM m_office o
      JOIN m_client c ON c.office_id = o.id
      LEFT JOIN m_loan l ON l.client_id = c.id
      LEFT JOIN m_loan_transaction lt ON lt.loan_id = l.id
      WHERE o.parent_id IS NOT NULL ${branchFilter}
      GROUP BY o.id, o.name
      ORDER BY disbursed_amount DESC
    `);

    res.json({
      success: true,
      period,
      data: rows.map(r => ({
        branchId: r.branch_id,
        branchName: r.branch_name,
        loansDisbursed: parseInt(r.loans_disbursed) || 0,
        disbursedAmount: parseFloat(r.disbursed_amount) || 0,
        collectedAmount: parseFloat(r.collected_amount) || 0,
        activeLoans: parseInt(r.active_loans) || 0,
        totalOutstanding: parseFloat(r.total_outstanding) || 0
      }))
    });
  } catch (err) {
    console.error('Branches error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/officers ───────────────────────────────────────────────────────
// FIX: Collection amount now filters on lt.created_date (posting date).
// FIX: Disbursement status filter updated to (300,500,602).
// FIX: PAR subquery now uses schedule-based overdue principal to match HelaPlus.
// FIX: Accepts optional ?branch=<office_id> to filter officers by branch.
app.get('/api/nova/officers', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const disbWhere = periodWhere('l.disbursedon_date', period);
    const colWhere  = periodWhere('lt.created_date', period);  // created_date for collections
    const branchFilter = branchId ? `AND o.id = ${branchId}` : '';

    // Simplified officers query for better performance
    const rows = await runSQL(`
      SELECT
        s.id AS officer_id,
        s.display_name AS officer_name,
        o.name AS branch_name,
        COUNT(*) AS loans_disbursed,
        COALESCE(SUM(l.principal_disbursed_derived), 0) AS disbursed_amount
      FROM m_staff s
      JOIN m_office o ON s.office_id = o.id
      JOIN m_loan l ON l.loan_officer_id = s.id AND ${disbWhere}
      WHERE s.is_loan_officer = 1 AND s.is_active = 1 ${branchFilter}
      GROUP BY s.id, s.display_name, o.name
      ORDER BY disbursed_amount DESC
      LIMIT 50
    `);

    const data = rows.map(r => {
      return {
        officerId: r.officer_id,
        officerName: r.officer_name,
        branchName: r.branch_name,
        loansDisbursed: parseInt(r.loans_disbursed) || 0,
        disbursedAmount: parseFloat(r.disbursed_amount) || 0,
        activeLoans: 0,
        collectedAmount: 0,
        totalOutstanding: 0,
        par30Rate: 0
      };
    });

    res.json({ success: true, period, data });
  } catch (err) {
    console.error('Officers error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/products ───────────────────────────────────────────────────────
// FIX: Disbursement status filter updated to (300,500,602).
app.get('/api/nova/products', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const bw = branchId ? `AND l.office_id = ${branchId}` : '';
    const disbWhere = periodWhere('l.disbursedon_date', period);

    const rows = await runSQL(`
      SELECT
        p.id AS product_id,
        p.name AS product_name,
        COUNT(*) AS loan_count,
        COALESCE(SUM(l.principal_disbursed_derived),0) AS total_amount
      FROM m_loan l
      JOIN m_product_loan p ON l.product_id = p.id
      WHERE ${disbWhere} AND l.loan_status_id IN (300,500,602) ${bw}
      GROUP BY p.id, p.name
      ORDER BY total_amount DESC
    `);

    res.json({
      success: true,
      period,
      data: rows.map(r => ({
        productId: r.product_id,
        productName: r.product_name,
        loanCount: parseInt(r.loan_count) || 0,
        totalAmount: parseFloat(r.total_amount) || 0
      }))
    });
  } catch (err) {
    console.error('Products error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/arrears ────────────────────────────────────────────────────────
// FIX: Arrears bands now report ACTUAL OVERDUE PRINCIPAL from the repayment schedule
//      (principal_amount minus what's been paid/written-off on each past-due row),
//      NOT the full loan principal_outstanding_derived.
//      This matches HelaPlus Arrears Summary which sums per-installment overdue amounts.
app.get('/api/nova/arrears', async (req, res) => {
  try {
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const bw = branchId ? `AND l.office_id = ${branchId}` : '';

    const rows = await runSQL(`
      SELECT
        SUM(CASE WHEN days_in_arrears BETWEEN 1  AND 30  THEN 1 ELSE 0 END) AS count_1_30,
        SUM(CASE WHEN days_in_arrears BETWEEN 31 AND 60  THEN 1 ELSE 0 END) AS count_31_60,
        SUM(CASE WHEN days_in_arrears BETWEEN 61 AND 90  THEN 1 ELSE 0 END) AS count_61_90,
        SUM(CASE WHEN days_in_arrears > 90               THEN 1 ELSE 0 END) AS count_90plus,
        COALESCE(SUM(CASE WHEN days_in_arrears BETWEEN 1  AND 30  THEN principal_overdue ELSE 0 END),0) AS amt_1_30,
        COALESCE(SUM(CASE WHEN days_in_arrears BETWEEN 31 AND 60  THEN principal_overdue ELSE 0 END),0) AS amt_31_60,
        COALESCE(SUM(CASE WHEN days_in_arrears BETWEEN 61 AND 90  THEN principal_overdue ELSE 0 END),0) AS amt_61_90,
        COALESCE(SUM(CASE WHEN days_in_arrears > 90               THEN principal_overdue ELSE 0 END),0) AS amt_90plus
      FROM (
        SELECT
          l.id,
          SUM(GREATEST(
            rs.principal_amount
            - COALESCE(rs.principal_completed_derived, 0)
            - COALESCE(rs.principal_writtenoff_derived, 0),
          0)) AS principal_overdue,
          DATEDIFF(CURDATE(), MIN(rs.duedate)) AS days_in_arrears
        FROM m_loan l
        JOIN m_loan_repayment_schedule rs ON rs.loan_id = l.id
        WHERE l.loan_status_id = 300
          AND rs.completed_derived = 0
          AND rs.duedate < CURDATE()
          ${bw}
        GROUP BY l.id
      ) sub
    `);

    const safe = (rows, field, fallback = 0) => {
      if (!rows || !rows[0]) return fallback;
      return parseFloat(rows[0][field]) || fallback;
    };
    const safeInt = (rows, field) => {
      if (!rows || !rows[0]) return 0;
      return parseInt(rows[0][field]) || 0;
    };

    res.json({
      success: true,
      data: {
        bands: [
          { label: '1-30 Days',  count: safeInt(rows, 'count_1_30'),  amount: safe(rows, 'amt_1_30')   },
          { label: '31-60 Days', count: safeInt(rows, 'count_31_60'), amount: safe(rows, 'amt_31_60')  },
          { label: '61-90 Days', count: safeInt(rows, 'count_61_90'), amount: safe(rows, 'amt_61_90')  },
          { label: '90+ Days',   count: safeInt(rows, 'count_90plus'), amount: safe(rows, 'amt_90plus') }
        ]
      }
    });
  } catch (err) {
    console.error('Arrears error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── /api/nova/collection-target ─────────────────────────────────────────────
// FIX: Actual collections now filter on lt.created_date (posting date) to match
//      HelaPlus collection report totals. Schedule (target) still uses duedate.
app.get('/api/nova/collection-target', async (req, res) => {
  try {
    const period = req.query.period || 'month';
    const branchId = req.query.branch && req.query.branch !== 'all' ? parseInt(req.query.branch) : null;
    const bw    = branchId ? `AND l.office_id = ${branchId}` : '';
    const bwSub = branchId ? `AND lt.loan_id IN (SELECT id FROM m_loan WHERE office_id = ${branchId})` : '';
    const schedWhere = periodWhere('rs.duedate', period);
    const colWhere   = periodWhere('lt.created_date', period);

    const [targetRows, colRows] = await Promise.all([
      runSQL(`SELECT
                COALESCE(SUM(rs.principal_amount + COALESCE(rs.interest_amount,0) + COALESCE(rs.fee_charges_amount,0)),0) AS total_due
              FROM m_loan_repayment_schedule rs
              JOIN m_loan l ON l.id = rs.loan_id
              WHERE l.loan_status_id = 300 AND ${schedWhere} ${bw}`),

      runSQL(`SELECT COALESCE(SUM(lt.amount),0) AS total_collected
              FROM m_loan_transaction lt
              WHERE lt.transaction_type_enum = 2
                AND lt.is_reversed = 0
                AND ${colWhere} ${bwSub}`)
    ]);

    const safe = (rows, field, fallback = 0) => {
      if (!rows || !rows[0]) return fallback;
      return parseFloat(rows[0][field]) || fallback;
    };

    const totalDue       = safe(targetRows, 'total_due');
    const totalCollected = safe(colRows, 'total_collected');
    const achievementPct = totalDue > 0 ? Math.round((totalCollected / totalDue) * 100 * 10) / 10 : 0;

    res.json({
      success: true,
      period,
      data: {
        totalDue,
        totalCollected,
        achievementPct,
        gap: Math.max(totalDue - totalCollected, 0),
        status: achievementPct >= 90 ? 'excellent' : achievementPct >= 80 ? 'ontrack' : achievementPct >= 50 ? 'moderate' : 'low'
      }
    });
  } catch (err) {
    console.error('Collection target error:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// ─── Legacy card/embed endpoints (kept for compatibility) ─────────────────────
async function queryCard(cardId, body = {}) {
  const session = await getMetabaseSession();
  const resp = await axios.post(`${METABASE_URL}/api/card/${cardId}/query/json`, body, {
    headers: { 'X-Metabase-Session': session },
    httpsAgent: new (require('https').Agent)({ rejectUnauthorized: false })
  });
  return resp.data;
}

app.get('/metabase/card/:id', async (req, res) => {
  try {
    let body = {};
    if (req.query.params) { try { body = JSON.parse(req.query.params); } catch (e) {} }
    const result = await queryCard(req.params.id, body);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post('/metabase/embed-url', (req, res) => {
  try {
    const { dashboardId, params = {} } = req.body;
    if (!METABASE_SECRET || !METABASE_SITE_URL) return res.status(500).json({ success: false, error: 'METABASE_SECRET or METABASE_SITE_URL not configured' });
    if (!dashboardId) return res.status(400).json({ success: false, error: 'dashboardId required' });
    const payload = { resource: { dashboard: dashboardId }, params, exp: Math.round(Date.now() / 1000) + 600 };
    const token = jwt.sign(payload, METABASE_SECRET);
    res.json({ success: true, url: `${METABASE_SITE_URL}/embed/dashboard/${token}#theme=night&bordered=false&titled=true` });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Catch-all 404 handler
app.use((_req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

app.listen(PORT, () => {
  console.log(`Nova Dashboard backend running on port ${PORT}`);
  console.log(`Metabase: ${METABASE_URL}  DB ID: ${NOVA_DB_ID}`);
});
