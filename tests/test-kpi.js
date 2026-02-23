// Direct test of KPI endpoint
const axios = require('axios');

(async () => {
  try {
    console.log('Testing KPI endpoint...');
    const response = await axios.get('http://localhost:3000/api/nova/kpis?period=month');
    console.log('Success:', JSON.stringify(response.data, null, 2));
  } catch (err) {
    console.error('Error Status:', err.response?.status);
    console.error('Error Body:', err.response?.data);
    console.error('Error Message:', err.message);
  }
})();
