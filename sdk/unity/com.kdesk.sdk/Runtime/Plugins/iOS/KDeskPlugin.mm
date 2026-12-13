// K Desk SDK v1.0.0 - iOS 네이티브: Unity 화면 위에 전체 화면 WKWebView 로 문의 화면을 띄움
// - 웹 ↔ 앱 브리지 v2: window.KDeskNativeInit(문서 시작 때 주입) + webkit.messageHandlers.kdesk.postMessage({action, payload})
//                      앱 → 웹: window.KDesk.onNative({...})
// - 사진 첨부는 WKWebView 기본 파일 선택 사용 (Info.plist 에 NSPhotoLibraryUsageDescription / NSCameraUsageDescription 필요)
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

extern UIViewController* UnityGetGLViewController();
extern "C" void UnitySendMessage(const char* obj, const char* method, const char* msg);

static NSString* MDStr(const char* s) { return s ? [NSString stringWithUTF8String:s] : @""; }

@interface KDeskWeakHandler : NSObject <WKScriptMessageHandler>
@property (nonatomic, weak) id<WKScriptMessageHandler> target;
@end
@implementation KDeskWeakHandler
- (void)userContentController:(WKUserContentController*)c didReceiveScriptMessage:(WKScriptMessage*)m {
    [self.target userContentController:c didReceiveScriptMessage:m];
}
@end

@interface KDeskViewController : UIViewController <WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate>
@property (nonatomic, strong) WKWebView* webView;
@property (nonatomic, copy) NSString* chatUrl;
@property (nonatomic, copy) NSString* bootJson;   // (init 으로 시작하는 이름은 ARC 가 생성자로 취급해서 피함)
@property (nonatomic, copy) NSString* callbackObject;
@end

static KDeskViewController* gKDesk = nil;

@implementation KDeskViewController

- (void)send:(NSDictionary*)ev {
    NSData* d = [NSJSONSerialization dataWithJSONObject:ev options:0 error:nil];
    if (!d) return;
    NSString* json = [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding];
    UnitySendMessage(self.callbackObject.UTF8String, "OnNativeEvent", json.UTF8String);
}

- (NSString*)bootJsonWithLocale {
    NSData* d = [self.bootJson dataUsingEncoding:NSUTF8StringEncoding];
    NSMutableDictionary* o = [[NSJSONSerialization JSONObjectWithData:d options:NSJSONReadingMutableContainers error:nil] mutableCopy] ?: [NSMutableDictionary new];
    NSMutableDictionary* ctx = [o[@"context"] isKindOfClass:[NSDictionary class]] ? [o[@"context"] mutableCopy] : [NSMutableDictionary new];
    if (!ctx[@"locale"]) ctx[@"locale"] = [NSLocale preferredLanguages].firstObject ?: @"en";
    ctx[@"os_version"] = [NSString stringWithFormat:@"iOS %@", [UIDevice currentDevice].systemVersion];
    o[@"context"] = ctx;
    NSData* out = [NSJSONSerialization dataWithJSONObject:o options:0 error:nil];
    return out ? [[NSString alloc] initWithData:out encoding:NSUTF8StringEncoding] : @"{}";
}

- (void)viewDidLoad {
    [super viewDidLoad];
    self.view.backgroundColor = [UIColor colorWithRed:0x75/255.0 green:0x06/255.0 blue:0xC4/255.0 alpha:1];   // 안전 영역(노치·홈바) 색 = 문의 화면 헤더색
    if (@available(iOS 13.0, *)) self.overrideUserInterfaceStyle = UIUserInterfaceStyleLight;

    WKWebViewConfiguration* cfg = [WKWebViewConfiguration new];
    WKUserContentController* ucc = [WKUserContentController new];
    KDeskWeakHandler* h = [KDeskWeakHandler new];
    h.target = self;
    [ucc addScriptMessageHandler:h name:@"kdesk"];
    NSString* js = [NSString stringWithFormat:@"window.KDeskNativeInit = %@;", [self bootJsonWithLocale]];
    [ucc addUserScript:[[WKUserScript alloc] initWithSource:js injectionTime:WKUserScriptInjectionTimeAtDocumentStart forMainFrameOnly:YES]];
    cfg.userContentController = ucc;
    cfg.allowsInlineMediaPlayback = YES;
    cfg.applicationNameForUserAgent = @"KDeskSDK/1.0.0";

    self.webView = [[WKWebView alloc] initWithFrame:CGRectZero configuration:cfg];
    self.webView.navigationDelegate = self;
    self.webView.UIDelegate = self;
    self.webView.backgroundColor = [UIColor whiteColor];
    self.webView.scrollView.contentInsetAdjustmentBehavior = UIScrollViewContentInsetAdjustmentNever;
    if (@available(iOS 16.4, *)) {
#if DEBUG
        self.webView.inspectable = YES;   // 디버그 빌드에서만 Safari 웹 검사기
#endif
    }
    self.webView.translatesAutoresizingMaskIntoConstraints = NO;
    [self.view addSubview:self.webView];
    UILayoutGuide* g = self.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [self.webView.topAnchor constraintEqualToAnchor:g.topAnchor],
        [self.webView.bottomAnchor constraintEqualToAnchor:g.bottomAnchor],
        [self.webView.leadingAnchor constraintEqualToAnchor:self.view.leadingAnchor],
        [self.webView.trailingAnchor constraintEqualToAnchor:self.view.trailingAnchor],
    ]];
    NSURL* url = [NSURL URLWithString:self.chatUrl];
    if (url) [self.webView loadRequest:[NSURLRequest requestWithURL:url]];
}

- (UIInterfaceOrientationMask)supportedInterfaceOrientations { return UIInterfaceOrientationMaskPortrait; }
- (UIInterfaceOrientation)preferredInterfaceOrientationForPresentation { return UIInterfaceOrientationPortrait; }
- (BOOL)shouldAutorotate { return NO; }
- (UIStatusBarStyle)preferredStatusBarStyle { return UIStatusBarStyleLightContent; }
- (BOOL)prefersStatusBarHidden { return NO; }

// 웹 → 앱
- (void)userContentController:(WKUserContentController*)c didReceiveScriptMessage:(WKScriptMessage*)m {
    if (![m.body isKindOfClass:[NSDictionary class]]) return;
    NSString* action = m.body[@"action"];
    if (![action isKindOfClass:[NSString class]]) return;
    if ([action isEqualToString:@"close"]) { [self closeSelf]; return; }
    NSMutableDictionary* ev = [NSMutableDictionary new];
    NSDictionary* p = [m.body[@"payload"] isKindOfClass:[NSDictionary class]] ? m.body[@"payload"] : @{};
    for (NSString* k in p) ev[k] = [NSString stringWithFormat:@"%@", p[k]];
    ev[@"type"] = action;
    [self send:ev];
}

// 링크: 같은 서버만 웹뷰 안에서, 나머지(외부·게임 딥링크)는 Unity 가 처리
- (void)webView:(WKWebView*)wv decidePolicyForNavigationAction:(WKNavigationAction*)a decisionHandler:(void (^)(WKNavigationActionPolicy))decision {
    NSURL* u = a.request.URL;
    NSString* scheme = u.scheme.lowercaseString ?: @"";
    NSURL* base = [NSURL URLWithString:self.chatUrl];
    BOOL web = [scheme isEqualToString:@"http"] || [scheme isEqualToString:@"https"];
    BOOL same = web && [u.host isEqualToString:base.host];
    if (same || [scheme isEqualToString:@"about"] || [scheme isEqualToString:@"blob"] || [scheme isEqualToString:@"data"]) { decision(WKNavigationActionPolicyAllow); return; }
    decision(WKNavigationActionPolicyCancel);
    if (u.absoluteString.length) [self send:@{ @"type": @"openUrl", @"url": u.absoluteString }];
}

// target=_blank 링크
- (WKWebView*)webView:(WKWebView*)wv createWebViewWithConfiguration:(WKWebViewConfiguration*)cfg forNavigationAction:(WKNavigationAction*)a windowFeatures:(WKWindowFeatures*)f {
    if (a.request.URL.absoluteString.length) [self send:@{ @"type": @"openUrl", @"url": a.request.URL.absoluteString }];
    return nil;
}

- (void)webView:(WKWebView*)wv didFailProvisionalNavigation:(WKNavigation*)n withError:(NSError*)error {
    [self showOffline];
}

- (void)showOffline {
    NSString* retry = [self.chatUrl stringByReplacingOccurrencesOfString:@"'" withString:@"%27"];
    NSString* html = [NSString stringWithFormat:@"<html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head>"
        "<body style='font-family:-apple-system;text-align:center;padding:30%% 24px;color:#333'>"
        "<p style='font-size:17px'>Network error</p><p style='color:#888'>Please check your connection.</p>"
        "<p><button style='font-size:16px;padding:10px 24px' onclick=\"location.href='%@'\">Retry</button></p>"
        "<p><button style='font-size:15px;padding:8px 20px' onclick=\"webkit.messageHandlers.kdesk.postMessage({action:'close',payload:{}})\">Close</button></p></body></html>", retry];
    [self.webView loadHTMLString:html baseURL:[NSURL URLWithString:self.chatUrl]];
}

- (void)setToken:(NSString*)token {
    NSData* d = [NSJSONSerialization dataWithJSONObject:@[token ?: @""] options:0 error:nil];
    NSString* arr = [[NSString alloc] initWithData:d encoding:NSUTF8StringEncoding];   // ["토큰"] → 안전하게 문자열 이스케이프
    NSString* js = [NSString stringWithFormat:@"window.KDesk&&window.KDesk.onNative({type:'token',token:%@[0]})", arr];
    [self.webView evaluateJavaScript:js completionHandler:nil];
}

- (void)closeSelf {
    if (gKDesk != self) return;
    [self.webView.configuration.userContentController removeScriptMessageHandlerForName:@"kdesk"];
    __weak KDeskViewController* weakSelf = self;
    [self dismissViewControllerAnimated:YES completion:^{
        KDeskViewController* s = weakSelf;
        if (gKDesk == s) gKDesk = nil;
        [s send:@{ @"type": @"closed" }];
    }];
}

@end

extern "C" {

void KDesk_Open(const char* chatUrl, const char* initJson, const char* callbackObject) {
    NSString* url = MDStr(chatUrl), *init = MDStr(initJson), *cb = MDStr(callbackObject);
    dispatch_async(dispatch_get_main_queue(), ^{
        if (gKDesk) return;
        KDeskViewController* vc = [KDeskViewController new];
        vc.chatUrl = url;
        vc.bootJson = init.length ? init : @"{}";
        vc.callbackObject = cb.length ? cb : @"KDeskCallbacks";
        vc.modalPresentationStyle = UIModalPresentationFullScreen;
        UIViewController* root = UnityGetGLViewController();
        while (root.presentedViewController) root = root.presentedViewController;
        gKDesk = vc;
        [root presentViewController:vc animated:YES completion:nil];
    });
}

void KDesk_SetToken(const char* token) {
    NSString* t = MDStr(token);
    dispatch_async(dispatch_get_main_queue(), ^{
        if (gKDesk) [gKDesk setToken:t];
    });
}

void KDesk_Close() {
    dispatch_async(dispatch_get_main_queue(), ^{
        if (gKDesk) [gKDesk closeSelf];
    });
}

bool KDesk_IsOpen() {
    return gKDesk != nil;
}

}
