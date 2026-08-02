import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { avatarFor } from '../theme';

export function CatAvatar({ avatarKey, size = 40 }: { avatarKey?: string; size?: number }) {
  const a = avatarFor(avatarKey);
  return (
    <View
      style={[
        styles.wrap,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: a.bg },
      ]}
      testID={`avatar-${a.key}`}
    >
      <Text style={{ fontSize: size * 0.55 }}>{a.emoji}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
});
