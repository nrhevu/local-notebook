/**
 * Custom text input with inline @ file autocomplete
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Box, Text, useInput } from 'ink';
import Fuse from 'fuse.js';
import { AutocompleteState } from '../types.js';
import {
  findActiveMention,
  fuzzyFilterFiles,
  insertFileAtMention,
  createFileFuzzySearch
} from '../utils/autocomplete.js';

interface AutocompleteTextInputProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: (value: string) => void;
  files: string[];
  placeholder?: string;
  isActive?: boolean;
}

export const AutocompleteTextInput: React.FC<AutocompleteTextInputProps> = ({
  value,
  onChange,
  onSubmit,
  files,
  placeholder = '',
  isActive = true
}) => {
  const [cursorOffset, setCursorOffset] = useState(value.length);
  const [autocomplete, setAutocomplete] = useState<AutocompleteState>({
    active: false,
    mentionStart: -1,
    filterText: '',
    selectedIndex: 0
  });

  // Create fuzzy search instance (memoized)
  const fuse = useMemo(() => createFileFuzzySearch(files), [files]);

  // Get filtered suggestions
  const suggestions = useMemo(() => {
    if (!autocomplete.active) return [];
    return fuzzyFilterFiles(fuse, autocomplete.filterText, files, 8);
  }, [fuse, files, autocomplete.active, autocomplete.filterText]);

  // Sync cursor when value changes externally
  useEffect(() => {
    setCursorOffset(prev => Math.min(prev, value.length));
  }, [value]);

  // Check for @ mention after cursor/text change
  const checkForMention = useCallback((text: string, cursor: number) => {
    const mention = findActiveMention(text, cursor);

    if (mention) {
      setAutocomplete({
        active: true,
        mentionStart: mention.start,
        filterText: mention.filterText,
        selectedIndex: 0
      });
    } else {
      setAutocomplete({
        active: false,
        mentionStart: -1,
        filterText: '',
        selectedIndex: 0
      });
    }
  }, []);

  const handleSelectSuggestion = useCallback(() => {
    if (!autocomplete.active || suggestions.length === 0) return;

    const selectedFile = suggestions[autocomplete.selectedIndex];
    const { newText, newCursorPosition } = insertFileAtMention(
      value,
      autocomplete.mentionStart,
      cursorOffset,
      selectedFile
    );

    onChange(newText);
    setCursorOffset(newCursorPosition);
    setAutocomplete({
      active: false,
      mentionStart: -1,
      filterText: '',
      selectedIndex: 0
    });
  }, [autocomplete, suggestions, value, cursorOffset, onChange]);

  useInput((input, key) => {
    if (!isActive) return;

    // Handle Escape - cancel autocomplete
    if (key.escape) {
      if (autocomplete.active) {
        setAutocomplete({
          active: false,
          mentionStart: -1,
          filterText: '',
          selectedIndex: 0
        });
        return;
      }
    }

    // Handle Ctrl+C - let parent handle exit
    if (key.ctrl && input === 'c') {
      return;
    }

    // When autocomplete is active, handle navigation
    if (autocomplete.active && suggestions.length > 0) {
      // Arrow keys navigate suggestions
      if (key.upArrow) {
        setAutocomplete(prev => ({
          ...prev,
          selectedIndex: Math.max(0, prev.selectedIndex - 1)
        }));
        return;
      }

      if (key.downArrow) {
        setAutocomplete(prev => ({
          ...prev,
          selectedIndex: Math.min(suggestions.length - 1, prev.selectedIndex + 1)
        }));
        return;
      }

      // Tab selects current suggestion
      if (key.tab) {
        handleSelectSuggestion();
        return;
      }

      // Enter selects if autocomplete active, otherwise submits
      if (key.return) {
        handleSelectSuggestion();
        return;
      }
    }

    // Normal input handling
    let nextValue = value;
    let nextCursor = cursorOffset;

    if (key.return) {
      // Submit if not in autocomplete mode
      if (!autocomplete.active) {
        onSubmit(value);
      }
      return;
    }

    if (key.leftArrow) {
      nextCursor = Math.max(0, cursorOffset - 1);
    } else if (key.rightArrow) {
      nextCursor = Math.min(value.length, cursorOffset + 1);
    } else if (key.backspace || key.delete) {
      if (cursorOffset > 0) {
        nextValue = value.slice(0, cursorOffset - 1) + value.slice(cursorOffset);
        nextCursor = cursorOffset - 1;
      }
    } else if (input && !key.ctrl && !key.meta) {
      // Insert character at cursor
      nextValue = value.slice(0, cursorOffset) + input + value.slice(cursorOffset);
      nextCursor = cursorOffset + input.length;
    }

    // Update state
    setCursorOffset(nextCursor);

    if (nextValue !== value) {
      onChange(nextValue);
    }

    // Check for @ mention after any change
    checkForMention(nextValue, nextCursor);
  }, { isActive });

  // Render the input text with cursor
  const renderValue = () => {
    if (value.length === 0) {
      return (
        <Text wrap="wrap">
          <Text inverse> </Text>
          <Text dimColor>{placeholder}</Text>
        </Text>
      );
    }

    // Split text into before cursor, cursor char, and after cursor
    const beforeCursor = value.slice(0, cursorOffset);
    const cursorChar = value[cursorOffset] || ' '; // Space if at end
    const afterCursor = value.slice(cursorOffset + 1);

    return (
      <Text wrap="wrap">
        {beforeCursor}
        <Text inverse>{cursorChar}</Text>
        {afterCursor}
      </Text>
    );
  };

  return (
    <Box flexDirection="column">
      {/* Main input line */}
      <Box>
        {renderValue()}
      </Box>

      {/* Autocomplete suggestions overlay */}
      {autocomplete.active && suggestions.length > 0 && (
        <Box
          flexDirection="column"
          marginTop={1}
          borderStyle="single"
          borderColor="cyan"
          paddingX={1}
        >
          <Text bold color="cyan">
            Files matching "{autocomplete.filterText || '*'}"
          </Text>
          {suggestions.map((file, idx) => (
            <Box key={file}>
              <Text
                color={idx === autocomplete.selectedIndex ? 'cyan' : undefined}
                bold={idx === autocomplete.selectedIndex}
              >
                {idx === autocomplete.selectedIndex ? '> ' : '  '}
                {file}
              </Text>
            </Box>
          ))}
          <Text dimColor>
            ↑↓ navigate | Tab/Enter select | Esc cancel
          </Text>
        </Box>
      )}

      {/* No matches message */}
      {autocomplete.active && suggestions.length === 0 && autocomplete.filterText && (
        <Box marginTop={1}>
          <Text dimColor>No files matching "{autocomplete.filterText}"</Text>
        </Box>
      )}
    </Box>
  );
};
