#!/usr/bin/env node
/**
 * Main entry point for LocalNotebook CLI
 */
import React, { useState, useEffect } from 'react';
import { render, Box, Text } from 'ink';
import * as dotenv from 'dotenv';
import * as path from 'path';
import * as fs from 'fs';
import { ChatUI } from './components/ChatUI.js';
import { PythonBridge } from './PythonBridge.js';
import { Message, BackendResponse } from './types.js';

// Load environment variables
dotenv.config();

const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentResponse, setCurrentResponse] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [bridge] = useState(() => new PythonBridge());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Check if .env exists
    const envPath = path.join(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) {
      setError('No .env file found. Please create one with your GOOGLE_API_KEY.');
      return;
    }

    // Check if API key is set
    if (!process.env.GOOGLE_API_KEY) {
      setError('GOOGLE_API_KEY not found in .env file.');
      return;
    }

    // Set up backend response handler
    bridge.onData((data: BackendResponse) => {
      if (data.error) {
        setError(data.error);
        setIsLoading(false);
      } else if (data.status) {
        // Status messages (indexing progress, etc.)
        // Could display these in UI if desired
        console.error('[Backend]', data.status);
      } else if (data.warning) {
        console.error('[Warning]', data.warning);
      } else if (data.token) {
        // Stream token - use functional update to avoid stale closure
        setCurrentResponse(prev => prev + data.token);
      } else if (data.done) {
        // Response complete - use functional update to capture latest value
        setCurrentResponse(prev => {
          if (prev) {
            setMessages(msgs => [...msgs, { role: 'assistant', content: prev }]);
          }
          return '';
        });
        setIsLoading(false);
      } else if (data.response) {
        // Non-streaming response
        const content = data.response || '';
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content }
        ]);
        setIsLoading(false);
      }
    });

    // Cleanup on unmount
    return () => {
      bridge.close();
    };
  }, [bridge]);

  const handleSubmit = (query: string, files: string[]) => {
    // Add user message
    const userMessage: Message = {
      role: 'user',
      content: query,
      files: files.length > 0 ? files : undefined
    };
    setMessages(prev => [...prev, userMessage]);

    // Reset state
    setCurrentResponse('');
    setIsLoading(true);
    setError(null);

    // Send to backend
    bridge.sendQuery({
      query,
      files
    });
  };

  if (error) {
    return (
      <Box flexDirection="column" padding={1}>
        <Box borderStyle="round" borderColor="red" paddingX={2}>
          <Text bold color="red">Error:</Text>
        </Box>
        <Box marginTop={1} paddingX={2}>
          <Text>{error}</Text>
        </Box>
        {error.includes('.env') && (
          <Box marginTop={1} paddingX={2}>
            <Text dimColor>
              Create a .env file with: GOOGLE_API_KEY=your_api_key_here
            </Text>
          </Box>
        )}
      </Box>
    );
  }

  return (
    <ChatUI
      messages={messages}
      currentResponse={currentResponse}
      isLoading={isLoading}
      onSubmit={handleSubmit}
    />
  );
};

// Render the app
render(React.createElement(App));
