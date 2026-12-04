import type { ChatPageLabels } from '@riftroom/ui';

// Ukrainian interface copy of the Chat; the @riftroom/ui widget receives every string via props.
export const chatLabels: ChatPageLabels = {
  title: 'Чат',
  expand: 'Відкрити чат',
  // D-15 app shell: Chat is a section of its own; closing it returns to the page that was open.
  collapse: 'Закрити чат',
  searchPlaceholder: 'Пошук розмов',
  conversations: 'Розмови',
  noConversations: 'Розмов ще немає. Напишіть другові — розмова з’явиться тут.',
  selectConversation: 'Оберіть розмову, щоб побачити повідомлення.',
  noMessages: 'Повідомлень ще немає. Почніть розмову першим.',
  messages: 'Повідомлення',
  composer: 'Повідомлення',
  composerPlaceholder: 'Напишіть повідомлення…',
  send: 'Надіслати',
  unread: (count) => `${count} непрочитан${count === 1 ? 'е' : 'их'}`,
  back: 'До розмов',
  loadingConversations: 'Завантаження розмов…',
  conversationsError: 'Не вдалося завантажити розмови.',
  loadingMessages: 'Завантаження повідомлень…',
  messagesError: 'Не вдалося завантажити повідомлення.',
  retry: 'Спробувати ще раз',
  conversationNotFound: 'Такої розмови немає. Оберіть іншу зі списку.',
  sendUnavailable: 'незабаром',
  sendUnavailableNote: 'Демо: надсилання з’явиться разом із сервером чату. Чернетка зберігається.',
};
