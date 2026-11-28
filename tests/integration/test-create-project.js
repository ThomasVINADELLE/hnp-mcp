#!/usr/bin/env node
const { spawn } = require('child_process');
const path = require('path');

// Start the MCP server
const server = spawn('node', [path.join(__dirname, 'src/index.js')], {
  stdio: ['pipe', 'pipe', 'inherit'],
  env: { ...process.env, NODE_ENV: 'test' }
});

let buffer = '';
let requestId = 1;

server.stdout.on('data', (data) => {
  buffer += data.toString();
  
  // Try to parse complete JSON messages
  while (buffer.includes('\n')) {
    const lines = buffer.split('\n');
    buffer = lines.pop();
    
    for (const line of lines) {
      if (!line.trim()) continue;
      try {
        const msg = JSON.parse(line);
        console.log('[SERVER]', JSON.stringify(msg, null, 2));
      } catch (e) {
        console.log('[RAW]', line);
      }
    }
  }
});

// Send messages after a short delay
setTimeout(() => {
  // Initialize
  const initMsg = {
    jsonrpc: '2.0',
    id: requestId++,
    method: 'initialize',
    params: {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'test', version: '1.0.0' }
    }
  };
  console.log('[CLIENT] Sending initialize...');
  server.stdin.write(JSON.stringify(initMsg) + '\n');

  // After init, list available tools
  setTimeout(() => {
    const toolsMsg = {
      jsonrpc: '2.0',
      id: requestId++,
      method: 'tools/list'
    };
    console.log('[CLIENT] Sending tools/list...');
    server.stdin.write(JSON.stringify(toolsMsg) + '\n');
  }, 500);

  // Call create_project
  setTimeout(() => {
    const createMsg = {
      jsonrpc: '2.0',
      id: requestId++,
      method: 'tools/call',
      params: {
        name: 'create_project',
        arguments: {
          name: 'MCP API Testing',
          description: 'Temporary project for testing HacknPlan MCP v8.0.0 file attachments API'
        }
      }
    };
    console.log('[CLIENT] Sending create_project...');
    server.stdin.write(JSON.stringify(createMsg) + '\n');
  }, 1000);

  // Exit after a delay
  setTimeout(() => {
    server.stdin.end();
    process.exit(0);
  }, 3000);
}, 100);

server.on('error', (err) => {
  console.error('[ERROR]', err);
  process.exit(1);
});
