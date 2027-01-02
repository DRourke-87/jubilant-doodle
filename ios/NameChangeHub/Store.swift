import Foundation
import StoreKit
import UIKit

/// The one-off "full version" purchase, through the App Store. Apple keeps the record of who bought it;
/// this remembers the last answer so the right screens show straight away, including offline.
@MainActor
final class Store {
    struct Failure: Error { let message: String }

    /// The same product ID is used in App Store Connect and Play Console.
    static let productID = "app.namechange.hub.full"
    private static let noStore = "Couldn't reach the App Store. Check your connection and try again."
    private let flag = "fullVersionOwned"

    private var product: Product?
    private var pending = false
    private var updates: Task<Void, Never>?
    /// Tells the page that something it shows (bought, waiting, price) has changed.
    var onChange: () -> Void = {}

    private var owned: Bool {
        get { UserDefaults.standard.bool(forKey: flag) }
        set { UserDefaults.standard.set(newValue, forKey: flag) }
    }

    /// Same shape as Android's purchaseStatus().
    func statusJSON() -> String {
        let status: [String: Any] = ["owned": owned, "pending": pending, "available": product != nil, "price": product?.displayPrice ?? ""]
        guard let data = try? JSONSerialization.data(withJSONObject: status),
              let json = String(data: data, encoding: .utf8) else { return "{}" }
        return json
    }

    func start() {
        // Purchases approved later (Ask to Buy), made on another device, or refunded.
        updates = Task { [weak self] in
            for await result in StoreKit.Transaction.updates {
                if case .verified(let transaction) = result { await transaction.finish() }
                await self?.refresh()
            }
        }
        Task { await refresh() }
    }

    deinit { updates?.cancel() }

    func refresh() async {
        await checkOwned()
        if product == nil { _ = await loadProduct() }
        onChange()
    }

    /// Apple keeps verified purchases on the phone, so this works offline too.
    private func checkOwned() async {
        var found = false
        for await result in StoreKit.Transaction.currentEntitlements {
            if case .verified(let t) = result, t.productID == Self.productID, t.revocationDate == nil { found = true }
        }
        owned = found
        if found { pending = false }
    }

    private func loadProduct() async -> Product? {
        if product == nil { product = try? await Product.products(for: [Self.productID]).first }
        return product
    }

    /// Answers "owned" or "pending".
    func buy() async -> Result<String, Failure> {
        guard let product = await loadProduct() else {
            return .failure(Failure(message: "The full version isn't available from the App Store right now. Check your connection and try again."))
        }
        do {
            switch try await product.purchase() {
            case .success(.verified(let transaction)):
                await transaction.finish()
                await checkOwned()
                owned = true
                onChange()
                return .success("owned")
            case .success(.unverified):
                return .failure(Failure(message: "The App Store couldn't confirm this purchase. Try Restore purchase."))
            case .pending:
                pending = true
                onChange()
                return .success("pending")
            case .userCancelled:
                return .failure(Failure(message: "cancelled"))
            @unknown default:
                return .failure(Failure(message: Self.noStore))
            }
        } catch {
            return .failure(Failure(message: "The App Store couldn't complete the purchase. Please try again."))
        }
    }

    /// Shows Apple's own sheet for App Store offer codes. A redeemed code arrives as a normal purchase.
    func redeem(in scene: UIWindowScene?) async -> Result<String, Failure> {
        guard #available(iOS 16.3, *), let scene else {
            return .failure(Failure(message: "Codes need iOS 16.3 or later. Update your iPhone in Settings, then try again."))
        }
        do { try await AppStore.presentOfferCodeRedeemSheet(in: scene) } catch {
            return .failure(Failure(message: Self.noStore))
        }
        await checkOwned()
        onChange()
        return .success("opened")
    }

    /// Asks Apple again (may show an Apple Account sign-in). Answers "owned", "pending" or "none".
    func restore() async -> Result<String, Failure> {
        do { try await AppStore.sync() } catch StoreKitError.userCancelled {
            return .failure(Failure(message: "cancelled"))
        } catch {
            return .failure(Failure(message: Self.noStore))
        }
        await checkOwned()
        onChange()
        return .success(owned ? "owned" : pending ? "pending" : "none")
    }
}
