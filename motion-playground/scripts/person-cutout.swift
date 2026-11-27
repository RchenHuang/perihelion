// Local Apple Vision segmentation. This tool never downloads or uploads media.
// Arguments are provided by server/person-cutout.ts; stdout is newline JSON progress.
import Foundation
import Vision
import CoreImage
import CoreImage.CIFilterBuiltins
import AVFoundation
import ImageIO
import Darwin

struct CutoutError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}
func report(_ object: [String: Any]) {
    if let data = try? JSONSerialization.data(withJSONObject: object), let line = String(data: data, encoding: .utf8) {
        print(line)
        fflush(stdout)
    }
}
func arguments() throws -> [String: String] {
    let raw = Array(CommandLine.arguments.dropFirst())
    guard raw.count % 2 == 0 else { throw CutoutError(message: "人物分离参数不完整") }
    var result: [String: String] = [:]
    for i in stride(from: 0, to: raw.count, by: 2) { result[raw[i]] = raw[i + 1] }
    guard result["--input"] != nil, result["--output"] != nil else { throw CutoutError(message: "缺少输入素材或输出目录") }
    return result
}

func run() async throws {
    let args = try arguments()
    let input = URL(fileURLWithPath: args["--input"]!)
    let output = URL(fileURLWithPath: args["--output"]!, isDirectory: true)
    let start = max(0, Double(args["--start"] ?? "0") ?? 0)
    let requestedDuration = min(120, max(0.1, Double(args["--duration"] ?? "5") ?? 5))
    let fps = min(60, max(1, Double(args["--fps"] ?? "12") ?? 12))
    let maxWidth = min(1920, max(320, Int(args["--max-width"] ?? "960") ?? 960))
    guard FileManager.default.fileExists(atPath: input.path) else { throw CutoutError(message: "输入素材不存在") }
    try FileManager.default.createDirectory(at: output, withIntermediateDirectories: true)

    let context = CIContext(options: [.cacheIntermediates: false])
    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let request = VNGeneratePersonSegmentationRequest()
    request.qualityLevel = .accurate
    request.outputPixelFormat = kCVPixelFormatType_OneComponent8
    let handler = VNSequenceRequestHandler()
    let still = CIImage(contentsOf: input, options: [.applyOrientationProperty: true])
    let isImage = still != nil
    var generator: AVAssetImageGenerator? = nil
    var duration = requestedDuration
    if !isImage {
        let asset = AVURLAsset(url: input)
        let assetTime = try await asset.load(.duration)
        let assetDuration = CMTimeGetSeconds(assetTime)
        guard assetDuration.isFinite, assetDuration > start else { throw CutoutError(message: "起播时间超出了素材长度") }
        duration = min(requestedDuration, assetDuration - start)
        let value = AVAssetImageGenerator(asset: asset)
        value.appliesPreferredTrackTransform = true
        value.requestedTimeToleranceBefore = .zero
        value.requestedTimeToleranceAfter = .zero
        value.maximumSize = CGSize(width: maxWidth, height: maxWidth * 3)
        generator = value
    }
    let count = isImage ? 1 : max(1, Int(ceil(duration * fps)))
    var width = 0, height = 0, detectedFrames = 0
    var frames: [String] = [], coverage: [Double] = []
    report(["stage": "processing", "frame": 0, "total": count, "progress": 0])
    for index in 0..<count {
        try autoreleasepool {
            let source: CIImage
            if isImage {
                guard let image = still else { throw CutoutError(message: "图片格式无法读取") }
                source = image
            } else {
                guard let video = generator else { throw CutoutError(message: "视频解码未启动") }
                let at = CMTime(seconds: start + Double(index) / fps, preferredTimescale: 60000)
                let image = try video.copyCGImage(at: at, actualTime: nil)
                source = CIImage(cgImage: image)
            }
            let origin = source.transformed(by: CGAffineTransform(translationX: -source.extent.minX, y: -source.extent.minY))
            let factor = min(1, Double(maxWidth) / origin.extent.width)
            let resized = origin.transformed(by: CGAffineTransform(scaleX: factor, y: factor))
            let rect = CGRect(x: 0, y: 0, width: floor(resized.extent.width), height: floor(resized.extent.height))
            guard rect.width > 0, rect.height > 0, let cgImage = context.createCGImage(resized, from: rect) else { throw CutoutError(message: "素材画面尺寸无效") }
            if index == 0 { width = cgImage.width; height = cgImage.height }
            guard cgImage.width == width, cgImage.height == height else { throw CutoutError(message: "素材在处理中改变了尺寸，请先转成固定尺寸视频") }
            try handler.perform([request], on: cgImage)
            guard let maskBuffer = request.results?.first?.pixelBuffer else { throw CutoutError(message: "人物分离没有返回有效遮罩") }
            CVPixelBufferLockBaseAddress(maskBuffer, .readOnly)
            let maskWidth = CVPixelBufferGetWidth(maskBuffer), maskHeight = CVPixelBufferGetHeight(maskBuffer)
            let stride = CVPixelBufferGetBytesPerRow(maskBuffer)
            var sum: UInt64 = 0
            if let address = CVPixelBufferGetBaseAddress(maskBuffer)?.assumingMemoryBound(to: UInt8.self) {
                for y in 0..<maskHeight { for x in 0..<maskWidth { sum += UInt64(address[y * stride + x]) } }
            }
            CVPixelBufferUnlockBaseAddress(maskBuffer, .readOnly)
            let ratio = Double(sum) / Double(maskWidth * maskHeight * 255)
            coverage.append(ratio)
            if ratio > 0.001 { detectedFrames += 1 }
            let mask = CIImage(cvPixelBuffer: maskBuffer).transformed(by: CGAffineTransform(scaleX: Double(width) / Double(maskWidth), y: Double(height) / Double(maskHeight)))
            let blend = CIFilter.blendWithMask()
            blend.inputImage = CIImage(cgImage: cgImage)
            blend.maskImage = mask
            blend.backgroundImage = CIImage(color: .clear).cropped(to: rect)
            guard let result = blend.outputImage?.cropped(to: rect) else { throw CutoutError(message: "人物透明层合成失败") }
            let filename = String(format: "frame_%06d.png", index)
            try context.writePNGRepresentation(of: result, to: output.appendingPathComponent(filename), format: .RGBA8, colorSpace: colorSpace)
            frames.append(filename)
            report(["stage": "processing", "frame": index + 1, "total": count, "progress": Double(index + 1) / Double(count)])
        }
    }
    guard detectedFrames > 0 else { throw CutoutError(message: "未检测到可分离的人物，请换一段人物清晰的素材") }
    let manifest: [String: Any] = ["version": 1, "fps": fps, "count": count, "duration": duration, "width": width, "height": height, "frames": frames, "sourceSrc": args["--source-src"] ?? "", "sourceStart": start, "requestedDuration": requestedDuration, "mediaType": isImage ? "image" : "video", "detectedFrames": detectedFrames, "coverageMin": coverage.min() ?? 0, "coverageMax": coverage.max() ?? 0]
    let data = try JSONSerialization.data(withJSONObject: manifest, options: [.prettyPrinted, .sortedKeys])
    try data.write(to: output.appendingPathComponent("manifest.json"), options: .atomic)
    report(["stage": "complete", "progress": 1, "count": count])
}

Task {
    do { try await run(); exit(0) }
    catch { report(["stage": "failed", "error": error.localizedDescription]); exit(1) }
}
dispatchMain()
