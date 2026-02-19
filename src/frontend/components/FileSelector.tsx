/**
 * File selector component for @ mentions
 */
import React, { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import SelectInput from 'ink-select-input';
import { getFilesInDirectory } from '../utils.js';

interface FileSelectorProps {
  onSelect: (file: string) => void;
  onCancel: () => void;
}

export const FileSelector: React.FC<FileSelectorProps> = ({ onSelect, onCancel }) => {
  const [files, setFiles] = useState<Array<{ label: string; value: string }>>([]);

  useEffect(() => {
    const cwd = process.cwd();
    const fileList = getFilesInDirectory(cwd, true);

    const items = fileList.map(file => ({
      label: file,
      value: file
    }));

    setFiles(items);
  }, []);

  const handleSelect = (item: { label: string; value: string }) => {
    onSelect(item.value);
  };

  if (files.length === 0) {
    return (
      <Box flexDirection="column" paddingX={2}>
        <Text color="yellow">No files found in current directory.</Text>
        <Text dimColor>Press Esc to cancel</Text>
      </Box>
    );
  }

  return (
    <Box flexDirection="column" paddingX={2}>
      <Box marginBottom={1}>
        <Text bold color="cyan">Select a file to mention:</Text>
      </Box>
      <SelectInput
        items={files}
        onSelect={handleSelect}
        limit={10}
      />
      <Box marginTop={1}>
        <Text dimColor>Use arrow keys to navigate, Enter to select, Esc to cancel</Text>
      </Box>
    </Box>
  );
};
