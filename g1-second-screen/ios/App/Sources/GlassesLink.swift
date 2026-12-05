import CoreBluetooth
import Foundation

/// The Bluetooth LE link to both G1 arms running ScouterKit's g1v0 firmware, as the core library's
/// Transport (Core/skios.cpp). Everything CoreBluetooth runs on `queue`; the library calls in from
/// its own thread through the C callbacks in `cLink`.
final class GlassesLink: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate, @unchecked Sendable {
    static let service = CBUUID(string: "F3DA4D59-277A-4FC9-A1ED-41C9C22D4400")
    static let channels = [CBUUID(string: "F3DA4D59-277A-4FC9-A1ED-41C9C22D4401"),  // CMD
                           CBUUID(string: "F3DA4D59-277A-4FC9-A1ED-41C9C22D4402")]  // CTRL
    static let events = CBUUID(string: "F3DA4D59-277A-4FC9-A1ED-41C9C22D4403")      // EVT
    private static let savedKey = ["g1.left", "g1.right"]

    private let queue = DispatchQueue(label: "g1.ble", qos: .userInitiated)
    private var central: CBCentralManager!
    private var wanted = [false, false]
    private var arms: [CBPeripheral?] = [nil, nil]
    private var writable: [[CBCharacteristic?]] = [[nil, nil], [nil, nil]]
    private var pending: [[(Int, Data)]] = [[], []]
    private var up = [false, false]
    private var pairID: String?

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: queue,
                                   options: [CBCentralManagerOptionRestoreIdentifierKey: "g1.central"])
    }

    /// The callbacks for skios_init. `self` must outlive the session.
    var cLink: skios_link {
        var link = skios_link()
        link.context = Unmanaged.passUnretained(self).toOpaque()
        link.connect = { ctx, arm in GlassesLink.from(ctx).connect(Int(arm)) }
        link.write = { ctx, arm, channel, bytes, n in
            guard let bytes else { return 0 }
            GlassesLink.from(ctx).write(Int(arm), Int(channel), Data(bytes: bytes, count: n))
            return 1
        }
        link.disconnect = { ctx, arm in GlassesLink.from(ctx).drop(Int(arm), reconnectAfter: nil) }
        link.hold = { ctx, arm, ms in GlassesLink.from(ctx).drop(Int(arm), reconnectAfter: Int(ms)) }
        link.stop = { ctx in GlassesLink.from(ctx).stop() }
        return link
    }

    private static func from(_ ctx: UnsafeMutableRawPointer?) -> GlassesLink {
        Unmanaged<GlassesLink>.fromOpaque(ctx!).takeUnretainedValue()
    }

    /// Forget the saved arms (to pick up another pair; new bonds are only made in the open case).
    func forget() { Self.savedKey.forEach { UserDefaults.standard.removeObject(forKey: $0) } }

    // MARK: actions (any thread)

    private func connect(_ arm: Int) {
        queue.async { self.wanted[arm] = true; self.attach(arm) }
    }

    private func write(_ arm: Int, _ channel: Int, _ data: Data) {
        queue.async { self.pending[arm].append((channel, data)); self.drain(arm) }
    }

    private func drop(_ arm: Int, reconnectAfter ms: Int?) {
        queue.async {
            if let p = self.arms[arm] { self.central.cancelPeripheralConnection(p) }
            guard let ms else { return }
            self.wanted[arm] = false
            self.queue.asyncAfter(deadline: .now() + .milliseconds(ms)) { self.wanted[arm] = true; self.attach(arm) }
        }
    }

    private func stop() {
        queue.async {
            self.wanted = [false, false]
            self.central.stopScan()
            self.arms.compactMap { $0 }.forEach { self.central.cancelPeripheralConnection($0) }
        }
    }

    // MARK: connecting (queue)

    private func attach(_ arm: Int) {
        guard wanted[arm], central.state == .poweredOn else { return }
        if let p = arms[arm] {
            if p.state == .disconnected { central.connect(p) }  // waits until in range, like autoConnect
            return
        }
        if let saved = UserDefaults.standard.string(forKey: Self.savedKey[arm]), let id = UUID(uuidString: saved),
           let p = central.retrievePeripherals(withIdentifiers: [id]).first {
            adopt(p, as: arm)
            return
        }
        if !central.isScanning {
            central.scanForPeripherals(withServices: [Self.service],
                                       options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        }
    }

    private func adopt(_ p: CBPeripheral, as arm: Int) {
        arms[arm] = p
        p.delegate = self
        UserDefaults.standard.set(p.identifier.uuidString, forKey: Self.savedKey[arm])
        skios_link_found(Int32(arm), p.identifier.uuidString)
        central.connect(p)
        if (0..<2).allSatisfy({ !wanted[$0] || arms[$0] != nil }) { central.stopScan() }
    }

    private func arm(of p: CBPeripheral) -> Int? { arms.firstIndex { $0?.identifier == p.identifier } }

    func centralManagerDidUpdateState(_ c: CBCentralManager) {
        switch c.state {
        case .poweredOn: (0..<2).forEach(attach)
        case .unauthorized: skios_link_problem(Int32(SK_G1_ERROR_BLUETOOTH), "Bluetooth permission denied")
        case .poweredOff: skios_link_problem(Int32(SK_G1_ERROR_BLUETOOTH), "Bluetooth is off")
        default: break
        }
    }

    func centralManager(_ c: CBCentralManager, willRestoreState dict: [String: Any]) {
        for p in dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral] ?? [] {
            for arm in 0..<2 where UserDefaults.standard.string(forKey: Self.savedKey[arm]) == p.identifier.uuidString {
                arms[arm] = p
                p.delegate = self
            }
        }
    }

    func centralManager(_ c: CBCentralManager, didDiscover p: CBPeripheral, advertisementData ad: [String: Any],
                        rssi: NSNumber) {
        var side = -1
        var noPanel: Int32 = 0
        var id = [CChar](repeating: 0, count: 32)
        if let m = ad[CBAdvertisementDataManufacturerDataKey] as? Data {
            side = Int(m.withUnsafeBytes {
                skios_arm_from_manufacturer_data($0.bindMemory(to: UInt8.self).baseAddress, m.count, &noPanel, &id, 32)
            })
        }
        let name = (ad[CBAdvertisementDataLocalNameKey] as? String) ?? p.name ?? ""
        if side < 0 { side = name.hasSuffix("_L") ? 0 : name.hasSuffix("_R") ? 1 : -1 }
        guard side >= 0, noPanel == 0, wanted[side], arms[side] == nil else { return }
        let pair = String(cString: id)
        if !pair.isEmpty {
            if let known = pairID, known != pair { return }  // an arm of other glasses
            pairID = pair
        }
        adopt(p, as: side)
    }

    func centralManager(_ c: CBCentralManager, didConnect p: CBPeripheral) {
        p.discoverServices([Self.service])
    }

    func centralManager(_ c: CBCentralManager, didFailToConnect p: CBPeripheral, error: Error?) {
        if let arm = arm(of: p) { queue.asyncAfter(deadline: .now() + 3) { self.attach(arm) } }
    }

    func centralManager(_ c: CBCentralManager, didDisconnectPeripheral p: CBPeripheral, error: Error?) {
        guard let arm = arm(of: p) else { return }
        writable[arm] = [nil, nil]
        pending[arm].removeAll()
        if up[arm] { up[arm] = false; skios_link_down(Int32(arm)) }
        attach(arm)
    }

    // MARK: GATT (queue)

    func peripheral(_ p: CBPeripheral, didDiscoverServices error: Error?) {
        guard let s = p.services?.first(where: { $0.uuid == Self.service }) else {
            skios_link_problem(Int32(SK_G1_ERROR_FIRMWARE), "\(p.name ?? "arm") is not running ScouterKit's firmware")
            return
        }
        p.discoverCharacteristics(Self.channels + [Self.events], for: s)
    }

    func peripheral(_ p: CBPeripheral, didDiscoverCharacteristicsFor s: CBService, error: Error?) {
        guard let arm = arm(of: p), let chars = s.characteristics else { return }
        for (i, uuid) in Self.channels.enumerated() { writable[arm][i] = chars.first { $0.uuid == uuid } }
        // Subscribing needs an encrypted link: iOS pairs here (first time: glasses in the open case).
        if let evt = chars.first(where: { $0.uuid == Self.events }) { p.setNotifyValue(true, for: evt) }
    }

    func peripheral(_ p: CBPeripheral, didUpdateNotificationStateFor ch: CBCharacteristic, error: Error?) {
        guard let arm = arm(of: p) else { return }
        if let error {
            skios_link_problem(Int32(SK_G1_ERROR_BONDING),
                               "pairing failed (\(error.localizedDescription)): pair again with the glasses in the open case")
            return
        }
        guard ch.isNotifying, !up[arm] else { return }
        up[arm] = true
        skios_link_up(Int32(arm), Int32(p.maximumWriteValueLength(for: .withoutResponse) + 3))
    }

    func peripheral(_ p: CBPeripheral, didUpdateValueFor ch: CBCharacteristic, error: Error?) {
        guard let arm = arm(of: p), let v = ch.value, ch.uuid == Self.events else { return }
        v.withUnsafeBytes { skios_link_data(Int32(arm), $0.bindMemory(to: UInt8.self).baseAddress, v.count) }
    }

    func peripheralIsReady(toSendWriteWithoutResponse p: CBPeripheral) {
        if let arm = arm(of: p) { drain(arm) }
    }

    /// Writes without response as fast as CoreBluetooth takes them, in order; the library's window
    /// and retransmissions take care of loss.
    private func drain(_ arm: Int) {
        guard let p = arms[arm], p.state == .connected else { pending[arm].removeAll(); return }
        while let item = pending[arm].first, p.canSendWriteWithoutResponse {
            let (channel, data) = item
            guard let ch = writable[arm][channel] else { pending[arm].removeFirst(); continue }
            p.writeValue(data, for: ch, type: .withoutResponse)
            pending[arm].removeFirst()
        }
    }
}
