/**
 * Main chat UI component
 */
import React, { useState, useEffect } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import TextInput from 'ink-text-input';
import { Message } from '../types.js';
import { FileSelector } from './FileSelector.js';

interface ChatUIProps {
  messages: Message[];
  currentResponse: string;
  isLoading: boolean;
  onSubmit: (query: string, files: string[]) => void;
}

export const ChatUI: React.FC<ChatUIProps> = ({
  messages,
  currentResponse,
  isLoading,
  onSubmit
}) => {
  const [input, setInput] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [showFileSelector, setShowFileSelector] = useState(false);
  const { exit } = useApp();

  useInput((inputChar, key) => {
    if (key.escape && showFileSelector) {
      setShowFileSelector(false);
    } else if (key.ctrl && inputChar === 'c') {
      exit();
    } else if (key.backspace && selectedFiles.length > 0 && input.length === 0) {
      // Remove last selected file when input is empty and backspace is pressed
      removeFile(selectedFiles.length - 1);
    }
  });

  const handleInputChange = (value: string) => {
    setInput(value);

    // Check if user typed '@' at the end
    if (value.endsWith('@')) {
      setShowFileSelector(true);
      setInput(value.slice(0, -1)); // Remove the '@'
    }
  };

  const handleFileSelect = (file: string) => {
    setSelectedFiles([...selectedFiles, file]);
    setShowFileSelector(false);
  };

  const handleSubmit = () => {
    if (input.trim() || selectedFiles.length > 0) {
      onSubmit(input.trim(), selectedFiles);
      setInput('');
      setSelectedFiles([]);
    }
  };

  const removeFile = (index: number) => {
    setSelectedFiles(selectedFiles.filter((_, i) => i !== index));
  };

  if (showFileSelector) {
    return (
      <FileSelector
        onSelect={handleFileSelect}
        onCancel={() => setShowFileSelector(false)}
      />
    );
  }

  return (
    <Box flexDirection="column" padding={1}>
      {/* Header */}
      <Box marginBottom={1} borderStyle="round" borderColor="cyan" paddingX={2}>
        <Text bold color="cyan">LocalNotebook CLI</Text>
        <Text dimColor> - Chat with your local files using Gemini</Text>
      </Box>

      {/* Chat history */}
      <Box flexDirection="column" marginBottom={1}>
        {messages.map((msg, idx) => (
          <Box key={idx} flexDirection="column" marginBottom={1}>
            <Box>
              <Text bold color={msg.role === 'user' ? 'green' : 'blue'}>
                {msg.role === 'user' ? 'You' : 'Assistant'}:
              </Text>
            </Box>
            {msg.files && msg.files.length > 0 && (
              <Box marginLeft={2}>
                <Text dimColor>Files: {msg.files.join(', ')}</Text>
              </Box>
            )}
            <Box marginLeft={2}>
              <Text>{msg.content}</Text>
            </Box>
          </Box>
        ))}

        {/* Current streaming response */}
        {currentResponse && (
          <Box flexDirection="column" marginBottom={1}>
            <Box>
              <Text bold color="blue">Assistant:</Text>
            </Box>
            <Box marginLeft={2}>
              <Text>{currentResponse}</Text>
            </Box>
          </Box>
        )}

        {/* Loading indicator */}
        {isLoading && !currentResponse && (
          <Box>
            <Text dimColor>Thinking...</Text>
          </Box>
        )}
      </Box>

      {/* Selected files display */}
      {selectedFiles.length > 0 && (
        <Box flexDirection="column" marginBottom={1}>
          <Text color="yellow">Selected files:</Text>
          {selectedFiles.map((file, idx) => (
            <Box key={idx} marginLeft={2}>
              <Text>
                {idx + 1}. {file}
                <Text dimColor> (Press Backspace to remove)</Text>
              </Text>
            </Box>
          ))}
        </Box>
      )}

      {/* Input area */}
      <Box borderStyle="single" borderColor="gray" paddingX={1}>
        <Text color="green">You: </Text>
        <TextInput
          value={input}
          onChange={handleInputChange}
          onSubmit={handleSubmit}
          placeholder="Type your message (use @ to mention files)..."
        />
      </Box>

      {/* Help text */}
      <Box marginTop={1}>
        <Text dimColor>
          Type @ to select files | Ctrl+C to exit
        </Text>
      </Box>
    </Box>
  );
};
