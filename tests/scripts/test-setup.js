// Quick test setup script
const http = require('http');

// Get API key from environment
const apiKey = process.env.HACKNPLAN_API_KEY;
if (!apiKey) {
  console.error('Error: HACKNPLAN_API_KEY environment variable not set');
  process.exit(1);
}

// Helper to make API requests
function makeRequest(method, path, body = null) {
  return new Promise((resolve, reject) => {
    const options = {
      hostname: 'api.hacknplan.com',
      port: 443,
      path: path,
      method: method,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          resolve(data);
        }
      });
    });

    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

// Create project
async function setup() {
  try {
    console.log('Creating project...');
    const project = await makeRequest('POST', '/v1/projects', {
      name: 'MCP API Testing',
      description: 'Temporary project for testing HacknPlan MCP v8.0.0 file attachments API'
    });
    console.log('Project created:', project);
  } catch (err) {
    console.error('Error:', err);
  }
}

setup();
