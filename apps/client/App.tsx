import React, { useState } from 'react';
import { SafeAreaView, View, Text, TextInput, Pressable, StyleSheet, ScrollView } from 'react-native';

const sections = [
  { key: 'earth', title: 'Земля', subtitle: '3D-планета, погода и исследование мира' },
  { key: 'contacts', title: 'Контакты', subtitle: 'Друзья, сообщения и звонки' },
  { key: 'ai', title: 'ИИ', subtitle: 'Голосовой и текстовый помощник' },
  { key: 'profile', title: 'Профиль', subtitle: 'Аватар, баннер и настройки' },
];

export default function App() {
  const [nickname, setNickname] = useState('');
  const [password, setPassword] = useState('');
  const [active, setActive] = useState<string | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');

  return <SafeAreaView style={styles.root}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.kicker}>FLY WORLD / ONLINE WORLD</Text>
    <Text style={styles.logo}>Fly World</Text>
    {!active ? <View style={styles.panel}>
      <Text style={styles.heading}>{mode === 'login' ? 'Вход в аккаунт' : 'Создать аккаунт'}</Text>
      <TextInput value={nickname} onChangeText={setNickname} placeholder="Никнейм" placeholderTextColor="#8391a8" autoCapitalize="none" style={styles.input} />
      <TextInput value={password} onChangeText={setPassword} placeholder="Пароль" placeholderTextColor="#8391a8" secureTextEntry style={styles.input} />
      <Pressable style={styles.primary} onPress={() => {}}><Text style={styles.primaryText}>{mode === 'login' ? 'Войти' : 'Зарегистрироваться'}</Text></Pressable>
      <Pressable onPress={() => setMode(mode === 'login' ? 'register' : 'login')}><Text style={styles.link}>{mode === 'login' ? 'Создать новый аккаунт' : 'У меня уже есть аккаунт'}</Text></Pressable>
      <Text style={styles.hint}>Подключение API появится после настройки сервера.</Text>
    </View> : <View style={styles.panel}>
      <Pressable onPress={() => setActive(null)}><Text style={styles.link}>← Главное меню</Text></Pressable>
      <Text style={styles.heading}>{sections.find((item) => item.key === active)?.title}</Text>
      <Text style={styles.description}>{sections.find((item) => item.key === active)?.subtitle}</Text>
      <Text style={styles.hint}>Модуль подготовлен к дальнейшей интеграции.</Text>
    </View>}
    {!active && <View style={styles.grid}>{sections.map((item) => <Pressable key={item.key} onPress={() => setActive(item.key)} style={styles.tile}><Text style={styles.tileTitle}>{item.title}</Text><Text style={styles.tileSub}>{item.subtitle}</Text></Pressable>)}</View>}
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({ root: { flex: 1, backgroundColor: '#07111f' }, content: { padding: 24, width: '100%', maxWidth: 900, alignSelf: 'center', gap: 18 }, kicker: { color: '#5ed9d1', letterSpacing: 3, fontSize: 11, marginTop: 24 }, logo: { color: '#f4f8ff', fontSize: 42, fontWeight: '800' }, panel: { backgroundColor: '#111f32', borderColor: '#243852', borderWidth: 1, borderRadius: 20, padding: 20, gap: 14 }, heading: { color: '#fff', fontSize: 23, fontWeight: '700' }, input: { color: '#fff', backgroundColor: '#091626', borderColor: '#2b405b', borderWidth: 1, borderRadius: 12, padding: 14 }, primary: { backgroundColor: '#43d6c5', borderRadius: 12, padding: 15, alignItems: 'center' }, primaryText: { color: '#06201f', fontWeight: '800' }, link: { color: '#6ce2d5', paddingVertical: 5 }, hint: { color: '#8192aa', fontSize: 12 }, grid: { gap: 12 }, tile: { backgroundColor: '#111f32', borderColor: '#243852', borderWidth: 1, borderRadius: 16, padding: 18, gap: 6 }, tileTitle: { color: '#f5f8ff', fontSize: 19, fontWeight: '700' }, tileSub: { color: '#9aabc1' }, description: { color: '#c5d2e3' } });
