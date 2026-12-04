/** Alle ikoner kommer fra én pakke (Lucide). */
import {
  ArrowDown, ArrowUp, Bell, Eye, EyeOff, Calendar, CalendarX, ChevronLeft, Check, ChevronRight, CircleHelp, ChevronDown, Ellipsis, Pin, PinOff, Maximize2, Minimize2, Trash2, FileText, Info, LayoutDashboard, Package, ReceiptText, Search,
  GitCompareArrows, TrendingUp, Wallet, Coins, GripVertical, Lightbulb, Mail, Megaphone, Plus, MessageCircle, Plug, Settings, Smartphone, Telescope, Users, TrendingDown, TriangleAlert, X, createElement,
} from 'lucide';

const ICONS = {
  campaign: GitCompareArrows, calendar: Calendar, prev: ChevronLeft, loss: TriangleAlert, cost: CircleHelp, ads: CalendarX, next: ChevronRight, info: Info, close: X, bell: Bell, check: Check,
  search: Search, settings: Settings, more: Ellipsis, overview: LayoutDashboard, orders: ReceiptText, products: Package,
  losses: TrendingDown, reports: FileText, mail: Mail, plug: Plug, campaigns: Megaphone, customers: Users, ask: MessageCircle, phone: Smartphone, vision: Telescope, concept: Lightbulb, grip: GripVertical, plus: Plus, chevron: ChevronDown, pin: Pin, unpin: PinOff, wider: Maximize2, narrower: Minimize2, trash: Trash2, hide: EyeOff, show: Eye, up: ArrowUp, down: ArrowDown, trend: TrendingUp, cash: Wallet, coins: Coins,
} as const;

export type IconName = keyof typeof ICONS;

export const icon = (name: IconName): SVGElement =>
  createElement(ICONS[name], { class: `icon icon-${name}`, width: 16, height: 16, 'stroke-width': 1.75, 'aria-hidden': 'true' });
