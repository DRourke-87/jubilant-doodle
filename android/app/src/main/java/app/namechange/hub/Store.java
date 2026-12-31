package app.namechange.hub;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClient.BillingResponseCode;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.function.Consumer;

/**
 * The one-off "full version" purchase, through Google Play. Google keeps the record of who bought it;
 * this remembers the last definite answer so the app also works offline. Everything runs on the main thread.
 */
final class Store {
    /** The same product ID is used in Play Console and App Store Connect. */
    static final String PRODUCT = "app.namechange.hub.full";
    private static final String NO_STORE = "Couldn't reach Google Play. Check your connection and that you're signed in to the Play Store, then try again.";

    private final Handler main = new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final BillingClient client;
    private final Runnable onChange;
    private final List<Consumer<Boolean>> waiting = new ArrayList<>();
    private boolean connecting;
    private ProductDetails product;
    private Consumer<String> buyDone, buyFailed;
    // Read from the page's thread (status), written on the main thread.
    private volatile boolean owned, pending, available;
    private volatile String price = "";

    Store(Context context, Runnable onChange) {
        this.onChange = onChange;
        prefs = context.getSharedPreferences("store", Context.MODE_PRIVATE);
        owned = prefs.getBoolean("owned", false);
        client = BillingClient.newBuilder(context)
            .setListener((result, purchases) -> main.post(() -> purchasesUpdated(result, purchases)))
            .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
            .build();
    }

    String status() {
        try {
            return new JSONObject().put("owned", owned).put("pending", pending).put("available", available).put("price", price).toString();
        } catch (Exception e) { return "{}"; }
    }

    /** Called when the app opens or comes back: picks up purchases approved, refunded or made elsewhere. */
    void refresh() {
        connect(ok -> {
            if (!ok) return;
            queryOwned(r -> { });
            if (product == null) loadProduct(r -> { });
        });
    }

    /** Answers "owned", "pending" or "none". */
    void restore(Consumer<String> done, Consumer<String> failed) {
        connect(ok -> {
            if (!ok) { failed.accept(NO_STORE); return; }
            queryOwned(answered -> {
                if (!answered) failed.accept(NO_STORE); else done.accept(owned ? "owned" : pending ? "pending" : "none");
            });
        });
    }

    void buy(Activity activity, Consumer<String> done, Consumer<String> failed) {
        if (buyDone != null) { failed.accept("cancelled"); return; }
        connect(ok -> {
            if (!ok) { failed.accept(NO_STORE); return; }
            loadProduct(found -> {
                if (!found) { failed.accept("The full version isn't available from Google Play right now. Please try again later."); return; }
                BillingFlowParams.ProductDetailsParams.Builder item = BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(product);
                ProductDetails.OneTimePurchaseOfferDetails offer = product.getOneTimePurchaseOfferDetails();
                if (offer != null && offer.getOfferToken() != null) item.setOfferToken(offer.getOfferToken());
                buyDone = done;
                buyFailed = failed;
                BillingResult r = client.launchBillingFlow(activity, BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(item.build())).build());
                if (r.getResponseCode() != BillingResponseCode.OK) purchasesUpdated(r, null);
            });
        });
    }

    void close() { client.endConnection(); }

    private void connect(Consumer<Boolean> then) {
        if (client.isReady()) { then.accept(true); return; }
        waiting.add(then);
        if (connecting) return;
        connecting = true;
        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(BillingResult r) { main.post(() -> connected(r.getResponseCode() == BillingResponseCode.OK)); }
            @Override public void onBillingServiceDisconnected() { main.post(() -> connected(false)); }
        });
    }

    private void connected(boolean ok) {
        connecting = false;
        List<Consumer<Boolean>> callbacks = new ArrayList<>(waiting);
        waiting.clear();
        for (Consumer<Boolean> c : callbacks) c.accept(ok);
    }

    private void loadProduct(Consumer<Boolean> then) {
        QueryProductDetailsParams.Product full = QueryProductDetailsParams.Product.newBuilder()
            .setProductId(PRODUCT).setProductType(BillingClient.ProductType.INAPP).build();
        client.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder().setProductList(Collections.singletonList(full)).build(),
            (r, result) -> main.post(() -> {
                if (r.getResponseCode() == BillingResponseCode.OK && !result.getProductDetailsList().isEmpty()) {
                    product = result.getProductDetailsList().get(0);
                    ProductDetails.OneTimePurchaseOfferDetails offer = product.getOneTimePurchaseOfferDetails();
                    price = offer == null ? "" : offer.getFormattedPrice();
                    available = true;
                    onChange.run();
                }
                then.accept(product != null);
            }));
    }

    /** Only a definite answer from Google Play changes what's remembered, so being offline never locks anyone out. */
    private void queryOwned(Consumer<Boolean> then) {
        client.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.INAPP).build(),
            (r, purchases) -> main.post(() -> {
                boolean answered = r.getResponseCode() == BillingResponseCode.OK;
                if (answered) apply(purchases, true);
                then.accept(answered);
            }));
    }

    private void purchasesUpdated(BillingResult r, List<Purchase> purchases) {
        Consumer<String> done = buyDone, failed = buyFailed;
        buyDone = null;
        buyFailed = null;
        switch (r.getResponseCode()) {
            case BillingResponseCode.OK:
                apply(purchases == null ? Collections.emptyList() : purchases, false);
                if (done != null) done.accept(owned ? "owned" : "pending");
                break;
            case BillingResponseCode.ITEM_ALREADY_OWNED:
                if (done != null) restore(done, failed); else refresh();
                break;
            case BillingResponseCode.USER_CANCELED:
                if (failed != null) failed.accept("cancelled");
                break;
            default:
                if (failed != null) failed.accept("Google Play couldn't complete the purchase. You haven't been charged by this app; please try again.");
        }
    }

    private void apply(List<Purchase> purchases, boolean complete) {
        boolean has = false, waits = false;
        for (Purchase p : purchases) {
            if (!p.getProducts().contains(PRODUCT)) continue;
            if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                has = true;
                // Google refunds purchases that aren't acknowledged within three days. A failure is retried at the next refresh.
                if (!p.isAcknowledged()) client.acknowledgePurchase(
                    AcknowledgePurchaseParams.newBuilder().setPurchaseToken(p.getPurchaseToken()).build(), x -> { });
            } else if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) waits = true;
        }
        boolean nowOwned = has || (!complete && owned);
        boolean changed = nowOwned != owned || waits != pending;
        owned = nowOwned;
        pending = waits;
        prefs.edit().putBoolean("owned", owned).apply();
        if (changed) onChange.run();
    }
}
