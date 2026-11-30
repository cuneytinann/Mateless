// #916 as proposed (proposed/patches, built by tools/build.sh <dir> p), against Mateless:
//   tests              LockTest's assertions, written out without munit
//   locks <fens>       per FEN: White flagged, Black flagged (1/0)
//   flag <csv>         chasolver's CSV (fen in column 12): rows where opponentHasInsufficientMaterial (a flag-fall draw),
//                      rows where both sides are locked (the game would have ended at the lock)
//   time <fens> [n]    ns per call of Lock.cannotBeMated (the side to move flagged)
import chess.*
import chess.Square.*
import chess.format.{ Fen, FullFen }
import chess.mateless.Lock
import chess.variant.{ Chess960, Crazyhouse, Standard, Variant }
import scala.io.Source

def at(fen: String, variant: Variant = Standard): Position = Fen.readWithMoveNumber(variant, FullFen(fen)).get.position
def zero(fen: String): Position = Fen.read(Standard, FullFen(fen)).get
def lines(path: String): Vector[String] =
  val s = Source.fromFile(path, "UTF-8")
  try s.getLines().toVector
  finally s.close()

var failures = 0
var checks = 0
def check(name: String, ok: Boolean): Unit =
  checks += 1
  if !ok then
    failures += 1
    println(s"FAILED: $name")

@main def proposed(command: String, rest: String*): Unit =
  command match
    case "tests" =>
      List(
        "8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 0 92",
        "3k4/8/3p4/2pP1p1p/p1P2PpP/P2K2P1/8/8 b - - 1 56",
        "8/8/4k3/p2p2p1/P2P2P1/2K5/8/8 w - - 0 75"
      ).foreach: fen =>
        check(s"locked: $fen autoDraw", at(fen).autoDraw)
        check(s"locked: $fen end", at(fen).end)
      check("clock 1 asked", at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 1 92").autoDraw)
      check("clock 2 not asked", !at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 2 92").autoDraw)
      check("the pawn move that locks",
        zero("8/8/4k3/3p2p1/1p1P1pP1/1P6/5P2/3K4 w - - 3 91").move(F2, F3, None).exists(_.after.autoDraw))
      val g = zero("8/8/1k6/p2p2p1/PK1P2Pp/7P/8/8 w - - 0 49")
      check("in the pawn's check: no lock yet", !g.autoDraw)
      check("a king steps out of a pawn's check into a lock", g.move(B4, C3, None).exists(_.after.autoDraw))
      check("Chess960", at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 0 92", Chess960).autoDraw)
      check("Crazyhouse not asked", !at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4[N] b - - 0 92", Crazyhouse).autoDraw)
      check("a knight on the board", !at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3KN3 b - - 0 92").autoDraw)
      check("a pawn can still capture", !at("8/8/4k3/3p2p1/1p1P1pP1/1P2P3/8/3K4 b - - 0 92").autoDraw)
      val f = at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3K4 b - - 47 92")
      check("flag: any clock, not autoDraw", !f.autoDraw)
      check("flag: any clock, draw", f.opponentHasInsufficientMaterial)
      val o = at("8/1p1k4/4p3/1P1pP1p1/1p1P2Pp/1P1K3P/8/8 w - - 0 47")
      check("flag: one side only, not dead", !o.autoDraw)
      check("flag: one side only, draw", o.opponentHasInsufficientMaterial)
      check("flag: step out of a pawn's check", at("8/8/1k6/p2p2p1/PK1P2Pp/7P/8/8 w - - 0 49").opponentHasInsufficientMaterial)
      check("flag: the only move takes the last rook", at("8/8/6R1/1p1p1k2/1P1Pp3/4P1p1/6P1/6K1 b - - 2 42").opponentHasInsufficientMaterial)
      check("flag: not locked (knight)", !at("8/8/4k3/3p2p1/1p1P1pP1/1P3P2/8/3KN3 b - - 47 92").opponentHasInsufficientMaterial)
      check("flag: not locked (capture)", !at("8/8/4k3/3p2p1/1p1P1pP1/1P2P3/8/3K4 b - - 0 92").opponentHasInsufficientMaterial)
      check("resign: locked side, own turn", at("8/1p1k4/4p3/1P1pP1p1/1p1P2Pp/1P1K3P/8/8 w - - 0 47").opponentHasInsufficientMaterial)
      check("resign: locked side, other turn", at("8/1p1k4/4p3/1P1pP1p1/1p1P2Pp/1P1K3P/8/8 b - - 0 47").playerHasInsufficientMaterial)
      check("resign: the other side can lose (1)", !at("8/1p1k4/4p3/1P1pP1p1/1p1P2Pp/1P1K3P/8/8 w - - 0 47").playerHasInsufficientMaterial)
      check("resign: the other side can lose (2)", !at("8/1p1k4/4p3/1P1pP1p1/1p1P2Pp/1P1K3P/8/8 b - - 0 47").opponentHasInsufficientMaterial)
      println(s"tests: $checks checks, $failures failed")
    case "locks" =>
      val out = new java.io.PrintWriter(new java.io.BufferedWriter(new java.io.OutputStreamWriter(System.out), 1 << 16))
      for f <- lines(rest.head) if f.nonEmpty do
        Fen.readWithMoveNumber(Standard, FullFen(f)).map(_.position) match
          case None => out.println("err")
          case Some(p) =>
            out.println(s"${if Lock.cannotBeMated(p, Color.White) then 1 else 0}\t${if Lock.cannotBeMated(p, Color.Black) then 1 else 0}")
      out.flush()
    case "flag" =>
      val ps = lines(rest.head).drop(1).filter(_.nonEmpty).flatMap(l => Fen.readWithMoveNumber(Standard, FullFen(l.split(',')(12).trim)).map(_.position))
      val flag = ps.count(_.opponentHasInsufficientMaterial)
      val both = ps.count(p => Lock.cannotBeMated(p, Color.White) && Lock.cannotBeMated(p, Color.Black))
      val either = ps.count(p => p.opponentHasInsufficientMaterial || (Lock.cannotBeMated(p, Color.White) && Lock.cannotBeMated(p, Color.Black)))
      println(s"rows ${ps.length}: flag-fall draws $flag; both sides locked $both; either $either")
    case "time" =>
      val ps = lines(rest.head).filter(_.nonEmpty).flatMap(f => Fen.readWithMoveNumber(Standard, FullFen(f.split('\t')(0))).map(_.position))
      val n = rest.lift(1).map(_.toInt).getOrElse(20)
      var x = 0
      for _ <- 1 to 5 do ps.foreach(p => if Lock.cannotBeMated(p, p.color) then x += 1)
      val t0 = System.nanoTime
      for _ <- 1 to n do ps.foreach(p => if Lock.cannotBeMated(p, p.color) then x += 1)
      val ns = (System.nanoTime - t0).toDouble / (n.toLong * ps.length)
      println(f"${ps.length} positions: $ns%.1f ns per call ($x)")
