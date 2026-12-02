// The app's routes for renderRouter (expo-router/testing-library), shared by the screen tests.
import AuthLayout from '@/app/(auth)/_layout';
import ForgotPassword from '@/app/(auth)/forgot-password';
import Welcome from '@/app/(auth)/index';
import LogIn from '@/app/(auth)/login';
import SignUp from '@/app/(auth)/signup';
import TabsLayout from '@/app/(tabs)/_layout';
import Chat from '@/app/(tabs)/chat';
import Home from '@/app/(tabs)/index';
import Profile from '@/app/(tabs)/profile';
import Udaku from '@/app/(tabs)/udaku';
import RootLayout from '@/app/_layout';
import Activity from '@/app/activity';
import Crop from '@/app/compose/crop';
import Create from '@/app/create';
import EditProfile from '@/app/edit-profile';
import FollowRequests from '@/app/follow-requests';
import Onboarding from '@/app/onboarding/index';
import Comments from '@/app/p/[id]/comments';
import PostDetail from '@/app/p/[id]/index';
import NotificationsStep from '@/app/onboarding/notifications';
import FindPeople from '@/app/onboarding/people';
import Settings from '@/app/settings/index';
import TagScreen from '@/app/t/[tag]';
import Saved from '@/app/saved';
import BlockedAccounts from '@/app/settings/blocked';
import DeleteAccount from '@/app/settings/delete-account';
import ChangePassword from '@/app/settings/password';
import Search from '@/app/search';
import UserProfile from '@/app/u/[username]/index';
import FollowListScreen from '@/app/u/[username]/[list]';
import NewStory from '@/app/story/new';
import StoryViewer from '@/app/story/[userId]';
import StoryViewers from '@/app/story/viewers/[id]';
import ChatWith from '@/app/chat/[userId]';
import ChatById from '@/app/chat/c/[id]';
import NewChat from '@/app/chat/new';
import RoomScreen from '@/app/r/[id]';
import RoomMembers from '@/app/room/members/[id]';
import StartRoom from '@/app/room/new';
import PickRoom from '@/app/room/pick';
import NewPoll from '@/app/room/poll/[id]';
import ApplyToSell from '@/app/sell';
import MyShop from '@/app/my-shop';
import ProductScreen from '@/app/product/[id]';
import EditProduct from '@/app/product/edit';
import ShopScreen from '@/app/shop/[sellerId]';
import Cart from '@/app/cart';
import Checkout from '@/app/checkout/[sellerId]';
import OrderScreen from '@/app/order/[id]/index';
import PayScreen from '@/app/order/[id]/pay';
import ReceiptScreen from '@/app/order/[id]/receipt';
import PaymentReturn from '@/app/pay/[id]';
import MyOrders from '@/app/orders';
import Payments from '@/app/payments';
import ShopPayments from '@/app/shop-payments';
import ShopSales from '@/app/shop-sales';
import ShopTransactions from '@/app/shop-transactions';
import ShopOrders from '@/app/shop-orders';
import ShopAgents from '@/app/shop-agents';
import Deliveries from '@/app/deliveries';

export const routes = {
  _layout: RootLayout,
  '(auth)/_layout': AuthLayout,
  '(auth)/index': Welcome,
  '(auth)/login': LogIn,
  '(auth)/signup': SignUp,
  '(auth)/forgot-password': ForgotPassword,
  '(tabs)/_layout': TabsLayout,
  '(tabs)/index': Home,
  '(tabs)/udaku': Udaku,
  '(tabs)/chat': Chat,
  '(tabs)/profile': Profile,
  search: Search,
  activity: Activity,
  create: Create,
  'edit-profile': EditProfile,
  'follow-requests': FollowRequests,
  'settings/index': Settings,
  'settings/password': ChangePassword,
  'settings/blocked': BlockedAccounts,
  'settings/delete-account': DeleteAccount,
  'onboarding/index': Onboarding,
  'onboarding/people': FindPeople,
  'onboarding/notifications': NotificationsStep,
  'u/[username]/index': UserProfile,
  'u/[username]/[list]': FollowListScreen,
  'compose/crop': Crop,
  'p/[id]/index': PostDetail,
  'p/[id]/comments': Comments,
  't/[tag]': TagScreen,
  saved: Saved,
  'story/new': NewStory,
  'story/[userId]': StoryViewer,
  'story/viewers/[id]': StoryViewers,
  'chat/[userId]': ChatWith,
  'chat/c/[id]': ChatById,
  'chat/new': NewChat,
  'r/[id]': RoomScreen,
  'room/new': StartRoom,
  'room/pick': PickRoom,
  'room/poll/[id]': NewPoll,
  'room/members/[id]': RoomMembers,
  sell: ApplyToSell,
  'my-shop': MyShop,
  'product/[id]': ProductScreen,
  'product/edit': EditProduct,
  'shop/[sellerId]': ShopScreen,
  cart: Cart,
  'checkout/[sellerId]': Checkout,
  'order/[id]/index': OrderScreen,
  'order/[id]/pay': PayScreen,
  'order/[id]/receipt': ReceiptScreen,
  'pay/[id]': PaymentReturn,
  orders: MyOrders,
  payments: Payments,
  'shop-payments': ShopPayments,
  'shop-sales': ShopSales,
  'shop-transactions': ShopTransactions,
  'shop-orders': ShopOrders,
  'shop-agents': ShopAgents,
  deliveries: Deliveries,
};
