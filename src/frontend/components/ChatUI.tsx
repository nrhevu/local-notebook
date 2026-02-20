/**
 * Main chat UI component with inline @ file autocomplete
 */
import React, { useState, useEffect, useMemo } from 'react';
import { Box, Text, useInput, useApp } from 'ink';
import { Message } from '../types.js';
import { AutocompleteTextInput } from './AutocompleteTextInput.js';
import { getFilesInDirectory } from '../utils.js';
import { parseInputMentions } from '../utils/autocomplete.js';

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
  const [files, setFiles] = useState<string[]>([]);
  const { exit } = useApp();

  // Load files once on mount
  useEffect(() => {
    const cwd = process.cwd();
    const fileList = getFilesInDirectory(cwd, true);
    setFiles(fileList);
  }, []);

  // Create set for fast lookup when parsing mentions
  const fileSet = useMemo(() => new Set(files), [files]);

  useInput((inputChar, key) => {
    if (key.ctrl && inputChar === 'c') {
      exit();
    }
  });

  const handleSubmit = (value: string) => {
    if (!value.trim()) return;

    // Parse @mentions from input
    const { cleanText, files: mentionedFiles } = parseInputMentions(value, fileSet);

    onSubmit(cleanText.trim(), mentionedFiles);
    setInput('');
  };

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

      {/* Input area with inline autocomplete */}
      <Box borderStyle="single" borderColor="gray" paddingX={1} flexDirection="column">
        <Box>
          <Text color="green">You: </Text>
        </Box>
        <AutocompleteTextInput
          value={input}
          onChange={setInput}
          onSubmit={handleSubmit}
          files={files}
          placeholder="Type your message (use @ to mention files)..."
          isActive={!isLoading}
        />
      </Box>

      {/* Help text */}
      <Box marginTop={1}>
        <Text dimColor>
          Type @ to autocomplete files | Ctrl+C to exit
        </Text>
      </Box>
    </Box>
  );
};
