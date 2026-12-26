import Link from 'next/link'

export default function NotFound() {
  return <div className="empty wrap"><p className="eyebrow">Nothing on this screen</p><h1 className="display">This page is not in the programme</h1><p>The film may have left the catalogue, or the address has a typo.</p><Link href="/browse" className="btn main">Browse the free films</Link></div>
}
