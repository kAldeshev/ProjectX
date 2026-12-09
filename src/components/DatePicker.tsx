import React from 'react';
import DateTimePicker from '@react-native-community/datetimepicker';

export interface DatePickerProps {
  value: Date;
  onClose: (picked?: Date) => void;
  /** 'time' picks hours and minutes, keeping the day. */
  mode?: 'date' | 'time';
}

export function DatePicker({ value, onClose, mode = 'date' }: DatePickerProps) {
  return (
    <DateTimePicker
      value={value}
      mode={mode}
      is24Hour
      display="default"
      onChange={(_, d) => {
        if (!d || mode === 'date') return onClose(d);
        const next = new Date(value);
        next.setHours(d.getHours(), d.getMinutes(), 0, 0);
        onClose(next);
      }}
    />
  );
}
