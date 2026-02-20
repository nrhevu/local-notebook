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
import { logger } from './utils/debug.js';

// Load environment variables
dotenv.config();

const App: React.FC = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [currentResponse, setCurrentResponse] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [bridge] = useState(() => new PythonBridge());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    logger.frontend('App initialization started');
    logger.frontend('Current working directory:', process.cwd());

    // Check if .env exists
    const envPath = path.join(process.cwd(), '.env');
    logger.frontend('Checking for .env at:', envPath);

    if (!fs.existsSync(envPath)) {
      logger.error('.env file not found');
      setError('No .env file found. Please create one with your GOOGLE_API_KEY.');
      return;
    }
    logger.frontend('.env file exists');

    // Check if API key is set
    const apiKey = process.env.GOOGLE_API_KEY;
    logger.frontend('GOOGLE_API_KEY present:', apiKey ? `YES (length: ${apiKey.length})` : 'NO');

    if (!apiKey) {
      logger.error('GOOGLE_API_KEY not set in environment');
      setError('GOOGLE_API_KEY not found in .env file.');
      return;
    }

    logger.frontend('Environment check passed, setting up bridge handler');

    // Set up backend response handler
    bridge.onData((data: BackendResponse) => {
      if (data.error) {
        logger.error('Backend error:', data.error.split('\n')[0]); // First line only
        if (data.traceback) {
          logger.frontend('Traceback available (full details in error display)');
        }

        // Combine error message with optional traceback for display
        let errorMessage = data.error;
        if (data.traceback) {
          errorMessage += '\n\n━━━ Python Traceback (for debugging) ━━━\n' + data.traceback;
        }
        setError(errorMessage);
        setIsLoading(false);
        logger.frontend('Error state updated, isLoading=false');
      } else if (data.status) {
        // Status messages (indexing progress, etc.) - always visible
        logger.backend(data.status);
      } else if (data.warning) {
        logger.warn(data.warning);
        if (data.traceback) {
          logger.frontend('Warning traceback:', data.traceback.substring(0, 100) + '...');
        }
      } else if (data.token) {
        // Stream token - DON'T log individual tokens (too verbose)
        setCurrentResponse(prev => prev + data.token);
      } else if (data.done) {
        // Response complete - use functional update to capture latest value
        setCurrentResponse(prev => {
          logger.frontend('Response complete. Length:', prev.length);
          if (prev) {
            setMessages(msgs => {
              logger.frontend('Adding assistant message. Previous count:', msgs.length);
              return [...msgs, { role: 'assistant', content: prev }];
            });
          }
          return '';
        });
        setIsLoading(false);
        logger.frontend('isLoading=false');
      } else if (data.response) {
        // Non-streaming response
        const content = data.response || '';
        logger.frontend('Non-streaming response. Length:', content.length);
        setMessages(prev => [
          ...prev,
          { role: 'assistant', content }
        ]);
        setIsLoading(false);
        logger.frontend('isLoading=false');
      } else {
        // Unknown message type - always log (important for debugging protocol issues)
        logger.error('Unknown backend message type:', Object.keys(data).join(', '));
      }
    });

    // Cleanup on unmount
    return () => {
      logger.frontend('App unmounting, closing bridge');
      bridge.close();
    };
  }, [bridge]);

  const handleSubmit = (query: string, files: string[]) => {
    logger.frontend('handleSubmit called');
    logger.frontend('Query length:', query.length, 'Files:', files.length);

    // Add user message
    const userMessage: Message = {
      role: 'user',
      content: query,
      files: files.length > 0 ? files : undefined
    };
    setMessages(prev => [...prev, userMessage]);
    logger.frontend('User message added to state');

    // Reset state
    setCurrentResponse('');
    setIsLoading(true);
    setError(null);
    logger.frontend('State reset: isLoading=true');

    // Send to backend
    logger.frontend('Sending query to backend with', files.length, 'file(s)');
    bridge.sendQuery({ query, files });
  };

  if (error) {
    logger.frontend('Rendering error UI');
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
